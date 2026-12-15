//! Transfers of the store: building them, waiting for them and settling what they find.

use std::time::Instant;

use crate::error::{KvtError, KvtResult};
use crate::io::{Completion, IoKind, IoTag, Transfer};
use crate::store::Store;

impl Store {
    pub(crate) fn submit_read(&mut self, layer: u32, block: u32, slot: u32) {
        let transfer = self.transfer(IoKind::Read, layer, block, slot);
        self.io.submit(transfer);
        let record = self.cfg.record_bytes();
        let stats = &mut self.stats.layers[layer as usize];
        stats.reads += 1;
        stats.read_bytes += record;
    }

    pub(crate) fn submit_write(&mut self, layer: u32, block: u32, slot: u32) {
        let transfer = self.transfer(IoKind::Write, layer, block, slot);
        self.io.submit(transfer);
        let record = self.cfg.record_bytes();
        let stats = &mut self.stats.layers[layer as usize];
        stats.writes += 1;
        stats.write_bytes += record;
    }

    fn transfer(&self, kind: IoKind, layer: u32, block: u32, slot: u32) -> Transfer {
        Transfer {
            tag: IoTag { kind, layer, slot },
            offset: self.file.record_offset(block, layer),
            k_page: self.pool.k_ptr(layer, slot),
            k_len: self.cfg.page_bytes_k(),
            v_page: self.pool.v_ptr(layer, slot),
            v_len: self.cfg.page_bytes_v(),
        }
    }

    pub(crate) fn kick_io(&mut self) -> KvtResult<()> {
        self.io.kick().map_err(|e| KvtError::from_io("io_uring submit", &e))
    }

    /// Blocks in io_uring_enter until a transfer completes and settles every completion found.
    /// A transfer that failed is kept in `deferred_error`; `take_io_error` returns it.
    pub(crate) fn wait_step(&mut self) -> KvtResult<()> {
        let mut done = std::mem::take(&mut self.completions);
        done.clear();
        let waited = self.io.wait_some(&mut done);
        self.settle(&mut done);
        self.completions = done;
        waited.map_err(|e| KvtError::from_io("io_uring wait", &e))
    }

    pub(crate) fn reap_io(&mut self) -> KvtResult<()> {
        let mut done = std::mem::take(&mut self.completions);
        done.clear();
        let reaped = self.io.reap(&mut done);
        self.settle(&mut done);
        self.completions = done;
        reaped.map_err(|e| KvtError::from_io("io_uring reap", &e))
    }

    pub(crate) fn take_io_error(&mut self) -> KvtResult<()> {
        match self.deferred_error.take() {
            Some(err) => Err(err),
            None => Ok(()),
        }
    }

    /// Waits for every transfer in flight or queued.
    pub(crate) fn drain_io(&mut self) -> KvtResult<()> {
        while self.io.pending() > 0 {
            self.wait_step()?;
        }
        self.take_io_error()
    }

    /// Adds the time spent blocked on reads to a layer's wait counter.
    pub(crate) fn add_read_wait(&mut self, layer: u32, since: Instant) {
        self.stats.layers[layer as usize].read_wait_ns += since.elapsed().as_nanos() as u64;
    }

    fn settle(&mut self, done: &mut Vec<Completion>) {
        for completion in done.drain(..) {
            self.settle_one(completion);
        }
    }

    fn settle_one(&mut self, done: Completion) {
        let failed = usize::try_from(done.result).map_or(true, |moved| moved != done.expected);
        if failed {
            let errno = if done.result < 0 { -done.result } else { libc::EIO };
            let what = format!(
                "{:?} of layer {} slot {} moved {} of {} bytes",
                done.tag.kind, done.tag.layer, done.tag.slot, done.result, done.expected
            );
            self.deferred_error.get_or_insert(KvtError::new(errno, what));
        }
        match done.tag.kind {
            IoKind::Read => {
                let table = &mut self.layers[done.tag.layer as usize];
                if failed && done.tag.slot >= self.cfg.n_ring {
                    table.release(done.tag.slot);
                } else {
                    table.in_flight[done.tag.slot as usize] = false;
                }
            }
            IoKind::Write => self.ring.write_done(done.tag.slot, !failed),
        }
    }
}
