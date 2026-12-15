//! io_uring: one readv or writev of two pages per record, straight between the file and the pool.

use std::collections::VecDeque;
use std::io;
use std::os::fd::RawFd;

use io_uring::{opcode, types, IoUring};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum IoKind {
    Read,
    Write,
}

/// Which pool slot of which layer a transfer belongs to.
#[derive(Clone, Copy, Debug)]
pub struct IoTag {
    pub kind: IoKind,
    pub layer: u32,
    pub slot: u32,
}

#[derive(Clone, Copy, Debug)]
pub struct Transfer {
    pub tag: IoTag,
    pub offset: u64,
    pub k_page: *mut u8,
    pub k_len: usize,
    pub v_page: *mut u8,
    pub v_len: usize,
}

#[derive(Clone, Copy, Debug)]
pub struct Completion {
    pub tag: IoTag,
    /// Bytes moved, or a negative errno.
    pub result: i32,
    pub expected: usize,
}

struct Op {
    tag: IoTag,
    expected: usize,
    /// The kernel reads these until the transfer completes, so an Op never moves.
    iov: [libc::iovec; 2],
}

pub struct Io {
    ring: IoUring,
    fd: RawFd,
    ops: Vec<Op>,
    free: Vec<u32>,
    queued: VecDeque<Transfer>,
    in_flight: usize,
}

impl Io {
    pub fn new(fd: RawFd, queue_depth: u32) -> io::Result<Io> {
        let ring = IoUring::new(queue_depth)?;
        let empty = libc::iovec { iov_base: std::ptr::null_mut(), iov_len: 0 };
        let ops = (0..queue_depth)
            .map(|_| Op { tag: IoTag { kind: IoKind::Read, layer: 0, slot: 0 }, expected: 0, iov: [empty, empty] })
            .collect();
        Ok(Io { ring, fd, ops, free: (0..queue_depth).collect(), queued: VecDeque::new(), in_flight: 0 })
    }

    /// Transfers submitted and not yet reaped, queued ones included.
    pub fn pending(&self) -> usize {
        self.in_flight + self.queued.len()
    }

    /// Queues a transfer; `kick` hands queued transfers to the kernel as the queue depth allows.
    pub fn submit(&mut self, transfer: Transfer) {
        self.queued.push_back(transfer);
    }

    pub fn kick(&mut self) -> io::Result<()> {
        let mut pushed = false;
        while let (Some(&id), Some(&transfer)) = (self.free.last(), self.queued.front()) {
            let op = &mut self.ops[id as usize];
            op.tag = transfer.tag;
            op.expected = transfer.k_len + transfer.v_len;
            op.iov = [
                libc::iovec { iov_base: transfer.k_page.cast(), iov_len: transfer.k_len },
                libc::iovec { iov_base: transfer.v_page.cast(), iov_len: transfer.v_len },
            ];
            let iov = op.iov.as_ptr();
            let fd = types::Fd(self.fd);
            let entry = match transfer.tag.kind {
                IoKind::Read => opcode::Readv::new(fd, iov, 2).offset(transfer.offset).build(),
                IoKind::Write => opcode::Writev::new(fd, iov, 2).offset(transfer.offset).build(),
            }
            .user_data(u64::from(id));
            // SAFETY: iov and the pool pages outlive the transfer: ops is never resized and the pool
            // is dropped after the last completion is reaped.
            let pushed_entry = unsafe { self.ring.submission().push(&entry) };
            if pushed_entry.is_err() {
                return Err(io::Error::new(io::ErrorKind::OutOfMemory, "the io_uring submission queue is full"));
            }
            self.free.pop();
            self.queued.pop_front();
            self.in_flight += 1;
            pushed = true;
        }
        if pushed {
            self.ring.submit()?;
        }
        Ok(())
    }

    /// Blocks in io_uring_enter until at least one transfer completes, then collects what finished.
    pub fn wait_some(&mut self, done: &mut Vec<Completion>) -> io::Result<()> {
        self.kick()?;
        if self.in_flight == 0 {
            return Ok(());
        }
        loop {
            match self.ring.submit_and_wait(1) {
                Ok(_) => break,
                Err(err) if err.kind() == io::ErrorKind::Interrupted => continue,
                Err(err) => return Err(err),
            }
        }
        self.collect(done);
        self.kick()
    }

    /// Collects what has finished, without waiting.
    pub fn reap(&mut self, done: &mut Vec<Completion>) -> io::Result<()> {
        self.collect(done);
        self.kick()
    }

    fn collect(&mut self, done: &mut Vec<Completion>) {
        for entry in self.ring.completion() {
            let id = entry.user_data() as usize;
            let op = &self.ops[id];
            done.push(Completion { tag: op.tag, result: entry.result(), expected: op.expected });
            self.free.push(id as u32);
            self.in_flight -= 1;
        }
    }
}
