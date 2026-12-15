//! The backing file: <dir>/<name>.kvt, scratch, created fresh and unlinked at close.

use std::ffi::CString;
use std::fs::{File, OpenOptions};
use std::os::fd::{AsRawFd, RawFd};
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::OpenOptionsExt;
use std::path::PathBuf;

use crate::config::Config;
use crate::error::{KvtError, KvtResult};

const FILE_MODE: u32 = 0o600;
const TMPFS_MAGIC: i64 = 0x0102_1994;
const RAMFS_MAGIC: i64 = 0x8584_58f6;

pub struct BackingFile {
    file: File,
    path: PathBuf,
    n_layers: u64,
    record_bytes: u64,
}

impl BackingFile {
    pub fn create(cfg: &Config) -> KvtResult<BackingFile> {
        if cfg.name.is_empty() || cfg.name.starts_with('.') || cfg.name.contains(['/', '\0']) {
            return Err(KvtError::invalid(format!("the backing-file name {:?} must be a plain file name", cfg.name)));
        }
        refuse_memory_filesystem(&cfg.dir)?;
        let path = cfg.dir.join(format!("{}.kvt", cfg.name));
        let file = OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .mode(FILE_MODE)
            .custom_flags(libc::O_DIRECT)
            .open(&path)
            .map_err(|e| KvtError::from_io(&format!("cannot create the backing file {} with O_DIRECT", path.display()), &e))?;
        claim_exclusively(&file, &path)?;
        Ok(BackingFile { file, path, n_layers: u64::from(cfg.n_layers), record_bytes: cfg.record_bytes() })
    }

    pub fn fd(&self) -> RawFd {
        self.file.as_raw_fd()
    }

    /// Record (layer, block) sits at (block * n_layers + layer) * record_bytes.
    pub fn record_offset(&self, block: u32, layer: u32) -> u64 {
        (u64::from(block) * self.n_layers + u64::from(layer)) * self.record_bytes
    }
}

impl Drop for BackingFile {
    fn drop(&mut self) {
        if let Err(err) = std::fs::remove_file(&self.path) {
            eprintln!("kv-tier: could not unlink {}: {err}", self.path.display());
        }
    }
}

/// Takes the file's lock, then empties it: "created fresh" must never truncate the records of a
/// live store that opened the same dir and name. The lock dies with the descriptor, so a file left
/// by a crashed process is free to take over.
fn claim_exclusively(file: &File, path: &std::path::Path) -> KvtResult<()> {
    // SAFETY: flock only reads the descriptor, which the File keeps open.
    if unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) } != 0 {
        let err = std::io::Error::last_os_error();
        let in_use = err.raw_os_error() == Some(libc::EWOULDBLOCK);
        let message = if in_use { "the backing file is in use by another store; give this store its own name".to_string() } else { err.to_string() };
        return Err(KvtError::new(if in_use { libc::EBUSY } else { err.raw_os_error().unwrap_or(libc::EIO) }, format!("cannot lock {}: {message}", path.display())));
    }
    file.set_len(0).map_err(|e| KvtError::from_io(&format!("cannot empty the backing file {}", path.display()), &e))
}

/// A tmpfs is RAM: a context "tiered" onto it would only move the memory, so it is refused.
fn refuse_memory_filesystem(dir: &std::path::Path) -> KvtResult<()> {
    let c_dir = CString::new(dir.as_os_str().as_bytes())
        .map_err(|_| KvtError::invalid("the backing-file folder contains a NUL byte"))?;
    // SAFETY: statfs writes only into `stats`; c_dir is a valid NUL-terminated path.
    let mut stats: libc::statfs = unsafe { std::mem::zeroed() };
    let status = unsafe { libc::statfs(c_dir.as_ptr(), &mut stats) };
    if status != 0 {
        let err = std::io::Error::last_os_error();
        return Err(KvtError::from_io(&format!("cannot inspect the backing-file folder {}", dir.display()), &err));
    }
    let fs_type = stats.f_type as i64;
    if fs_type == TMPFS_MAGIC || fs_type == RAMFS_MAGIC {
        return Err(KvtError::invalid(format!(
            "the backing-file folder {} is on a tmpfs/ramfs (RAM); use a disk folder such as ext4",
            dir.display()
        )));
    }
    Ok(())
}
