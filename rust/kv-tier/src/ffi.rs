//! The C ABI of include/kv_tier.h: every call returns 0 or a negative errno, and kvt_last_error holds why.

#![allow(non_camel_case_types, clippy::missing_safety_doc)]

use std::ffi::{c_char, c_int, c_void, CStr};
use std::os::unix::ffi::OsStrExt;
use std::path::PathBuf;
use std::{ptr, slice};

use crate::config::{Config, LookaheadMode};
use crate::error::{KvtError, KvtResult};
use crate::store::Store;

pub type kvt_store = Store;

#[repr(C)]
pub struct kvt_config {
    pub dir: *const c_char,
    pub name: *const c_char,
    pub n_layers: u32,
    pub row_bytes_k: u32,
    pub row_bytes_v: u32,
    pub cells_per_block: u32,
    pub n_cells: u32,
    pub n_ring: u32,
    pub n_slots: u32,
    pub cut_blocks_max: u32,
    pub hint_blocks_max: u32,
    pub queue_depth: u32,
    pub lookahead: u32,
}

impl kvt_config {
    unsafe fn to_config(&self) -> KvtResult<Config> {
        if self.dir.is_null() || self.name.is_null() {
            return Err(KvtError::invalid("kvt_open: dir and name must not be NULL"));
        }
        let dir = PathBuf::from(std::ffi::OsStr::from_bytes(CStr::from_ptr(self.dir).to_bytes()));
        let name = CStr::from_ptr(self.name)
            .to_str()
            .map_err(|_| KvtError::invalid("kvt_open: name is not UTF-8"))?
            .to_owned();
        let lookahead = LookaheadMode::from_code(self.lookahead)
            .ok_or_else(|| KvtError::invalid(format!("kvt_open: lookahead {} is not 0, 1 or 2", self.lookahead)))?;
        Ok(Config {
            dir,
            name,
            n_layers: self.n_layers,
            row_bytes_k: self.row_bytes_k,
            row_bytes_v: self.row_bytes_v,
            cells_per_block: self.cells_per_block,
            n_cells: self.n_cells,
            n_ring: self.n_ring,
            n_slots: self.n_slots,
            cut_blocks_max: self.cut_blocks_max,
            hint_blocks_max: self.hint_blocks_max,
            queue_depth: self.queue_depth,
            lookahead,
        })
    }
}

#[no_mangle]
pub unsafe extern "C" fn kvt_open(cfg: *const kvt_config, err: *mut c_char, err_len: usize) -> *mut kvt_store {
    let opened = match cfg.as_ref() {
        Some(cfg) => cfg.to_config().and_then(Store::open),
        None => Err(KvtError::invalid("kvt_open: cfg is NULL")),
    };
    match opened {
        Ok(store) => Box::into_raw(Box::new(store)),
        Err(error) => {
            write_message(err, err_len, &error.message);
            ptr::null_mut()
        }
    }
}

#[no_mangle]
pub unsafe extern "C" fn kvt_close(s: *mut kvt_store) {
    if !s.is_null() {
        drop(Box::from_raw(s));
    }
}

#[no_mangle]
pub unsafe extern "C" fn kvt_pool_base(s: *mut kvt_store, bytes: *mut usize) -> *mut c_void {
    let Some(store) = s.as_ref() else { return ptr::null_mut() };
    let (base, len) = store.pool_base();
    if !bytes.is_null() {
        *bytes = len;
    }
    base.cast()
}

#[no_mangle]
pub unsafe extern "C" fn kvt_pool_k(s: *mut kvt_store, layer: u32) -> *mut c_void {
    s.as_ref().and_then(|store| store.pool_k(layer)).map_or(ptr::null_mut(), |p| p.cast())
}

#[no_mangle]
pub unsafe extern "C" fn kvt_pool_v(s: *mut kvt_store, layer: u32) -> *mut c_void {
    s.as_ref().and_then(|store| store.pool_v(layer)).map_or(ptr::null_mut(), |p| p.cast())
}

#[no_mangle]
pub unsafe extern "C" fn kvt_rows(s: *const kvt_store) -> i32 {
    s.as_ref().map_or(0, |store| store.rows())
}

#[no_mangle]
pub unsafe extern "C" fn kvt_begin(s: *mut kvt_store, cells: *const i32, n: u32, rows_out: *mut i32) -> c_int {
    run(s, |store| {
        let (cells, rows) = lists(cells, n, rows_out)?;
        store.begin(cells, rows)
    })
}

#[no_mangle]
pub unsafe extern "C" fn kvt_map(s: *mut kvt_store, layer: u32, cells: *const i32, n: u32, rows_out: *mut i32) -> c_int {
    run(s, |store| {
        let (cells, rows) = lists(cells, n, rows_out)?;
        store.map(layer, cells, rows)
    })
}

#[no_mangle]
pub unsafe extern "C" fn kvt_hint(s: *mut kvt_store, layer: u32, cells: *const i32, n: u32) -> c_int {
    run(s, |store| {
        if n == 0 {
            return Ok(());
        }
        if cells.is_null() {
            return Err(KvtError::invalid("kvt_hint: cells is NULL"));
        }
        store.hint(layer, slice::from_raw_parts(cells, n as usize))
    })
}

#[no_mangle]
pub unsafe extern "C" fn kvt_commit(s: *mut kvt_store, step_us: u64) -> c_int {
    run(s, |store| store.commit(step_us))
}

#[no_mangle]
pub unsafe extern "C" fn kvt_truncate(s: *mut kvt_store, cell0: i32) -> c_int {
    run(s, |store| store.truncate(cell0))
}

#[no_mangle]
pub unsafe extern "C" fn kvt_clear(s: *mut kvt_store) -> c_int {
    run(s, |store| store.clear())
}

#[no_mangle]
pub unsafe extern "C" fn kvt_lookahead_active(s: *const kvt_store) -> c_int {
    s.as_ref().map_or(0, |store| c_int::from(store.lookahead_active()))
}

#[no_mangle]
pub unsafe extern "C" fn kvt_chunk_groups(s: *const kvt_store, n_groups: u32) -> u32 {
    s.as_ref().map_or(n_groups.max(1), |store| store.chunk_groups(n_groups))
}

#[no_mangle]
pub unsafe extern "C" fn kvt_stats_json(s: *const kvt_store, buf: *mut c_char, len: usize) -> c_int {
    let Some(store) = s.as_ref() else { return -libc::EINVAL };
    let json = store.stats_json();
    if buf.is_null() || len < json.len() + 1 {
        store.set_error(&format!("kvt_stats_json: the stats line is {} bytes and the buffer holds {len}", json.len() + 1));
        return -libc::ERANGE;
    }
    ptr::copy_nonoverlapping(json.as_ptr(), buf.cast::<u8>(), json.len());
    *buf.add(json.len()) = 0;
    0
}

#[no_mangle]
pub unsafe extern "C" fn kvt_last_error(s: *const kvt_store) -> *const c_char {
    s.as_ref().map_or(c"kvt: NULL store".as_ptr(), |store| store.last_error_ptr())
}

/// Runs a store call, turning its error into a negative errno and the message for kvt_last_error.
unsafe fn run(s: *mut kvt_store, call: impl FnOnce(&mut Store) -> KvtResult<()>) -> c_int {
    let Some(store) = s.as_mut() else { return -libc::EINVAL };
    match call(store) {
        Ok(()) => 0,
        Err(error) => {
            store.set_error(&error.message);
            -error.errno.abs()
        }
    }
}

unsafe fn lists<'a>(cells: *const i32, n: u32, rows_out: *mut i32) -> KvtResult<(&'a [i32], &'a mut [i32])> {
    if n == 0 {
        return Ok((&[], &mut []));
    }
    if cells.is_null() || rows_out.is_null() {
        return Err(KvtError::invalid("cells and rows_out must not be NULL"));
    }
    Ok((slice::from_raw_parts(cells, n as usize), slice::from_raw_parts_mut(rows_out, n as usize)))
}

fn write_message(buf: *mut c_char, len: usize, message: &str) {
    if buf.is_null() || len == 0 {
        return;
    }
    let copied = message.len().min(len - 1);
    // SAFETY: the caller promised len writable bytes at buf; copied + 1 <= len.
    unsafe {
        ptr::copy_nonoverlapping(message.as_ptr(), buf.cast::<u8>(), copied);
        *buf.add(copied) = 0;
    }
}
