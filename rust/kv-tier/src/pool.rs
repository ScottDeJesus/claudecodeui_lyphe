//! The pool: one 2 MiB-aligned region holding every layer's K and V slots, and each layer's slot tables.

use std::ptr;

use crate::config::Config;
use crate::error::{KvtError, KvtResult};
use crate::lru::Lru;

/// "No block" / "no slot" in the dense tables.
pub const NIL: u32 = u32::MAX;
const REGION_ALIGN: usize = 2 << 20;

/// Layer l holds its K slots, then its V slots, at l * layer_stride; slot i is rows 4i..4i+3.
pub struct Pool {
    raw: *mut libc::c_void,
    raw_len: usize,
    base: *mut u8,
    bytes: usize,
    page_k: usize,
    page_v: usize,
    n_slots: usize,
    layer_stride: usize,
}

impl Pool {
    pub fn new(cfg: &Config) -> KvtResult<Pool> {
        let page_k = cfg.page_bytes_k();
        let page_v = cfg.page_bytes_v();
        let n_slots = cfg.n_slots as usize;
        let layer_stride = n_slots * (page_k + page_v);
        let bytes = layer_stride * cfg.n_layers as usize;
        let rounded = bytes.next_multiple_of(REGION_ALIGN);
        let raw_len = rounded + REGION_ALIGN;
        // SAFETY: an anonymous private mapping touches no existing memory.
        let raw = unsafe {
            libc::mmap(ptr::null_mut(), raw_len, libc::PROT_READ | libc::PROT_WRITE, libc::MAP_PRIVATE | libc::MAP_ANONYMOUS, -1, 0)
        };
        if raw == libc::MAP_FAILED {
            let err = std::io::Error::last_os_error();
            return Err(KvtError::from_io(&format!("cannot map a {} MiB pool", bytes >> 20), &err));
        }
        let misalignment = raw as usize % REGION_ALIGN;
        let skip = if misalignment == 0 { 0 } else { REGION_ALIGN - misalignment };
        // SAFETY: raw_len holds the rounded size plus one alignment unit, so base + rounded stays inside.
        let base = unsafe { (raw as *mut u8).add(skip) };
        // Huge pages cut the page-table cost of a pool this size; the kernel may decline, which is harmless.
        unsafe { libc::madvise(base as *mut libc::c_void, rounded, libc::MADV_HUGEPAGE) };
        Ok(Pool { raw, raw_len, base, bytes, page_k, page_v, n_slots, layer_stride })
    }

    pub fn base(&self) -> *mut u8 {
        self.base
    }

    pub fn bytes(&self) -> usize {
        self.bytes
    }

    pub fn k_ptr(&self, layer: u32, slot: u32) -> *mut u8 {
        debug_assert!((slot as usize) < self.n_slots);
        // SAFETY: callers pass a layer and slot below the configured counts, so the offset is inside the region.
        unsafe { self.base.add(layer as usize * self.layer_stride + slot as usize * self.page_k) }
    }

    pub fn v_ptr(&self, layer: u32, slot: u32) -> *mut u8 {
        debug_assert!((slot as usize) < self.n_slots);
        // SAFETY: as k_ptr; the V slots follow the layer's K slots.
        unsafe { self.base.add(layer as usize * self.layer_stride + self.n_slots * self.page_k + slot as usize * self.page_v) }
    }

    /// Copies one slot's K and V pages to another slot of the same layer.
    pub fn copy_slot(&self, layer: u32, from: u32, to: u32) {
        debug_assert_ne!(from, to);
        // SAFETY: two distinct slots of one layer never overlap, and both lie inside the region.
        unsafe {
            ptr::copy_nonoverlapping(self.k_ptr(layer, from), self.k_ptr(layer, to), self.page_k);
            ptr::copy_nonoverlapping(self.v_ptr(layer, from), self.v_ptr(layer, to), self.page_v);
        }
    }
}

impl Drop for Pool {
    fn drop(&mut self) {
        // SAFETY: raw and raw_len are exactly what mmap returned and was asked for.
        unsafe { libc::munmap(self.raw, self.raw_len) };
    }
}

/// One layer's read cache: which block each slot holds, which slots have a read in flight, and the LRU order.
/// Slots below n_ring belong to the write ring and are only ever touched through `in_flight`.
pub struct LayerTable {
    pub slot_of_block: Vec<u32>,
    pub block_of_slot: Vec<u32>,
    pub in_flight: Vec<bool>,
    /// Filled by a hint and not yet named by a map.
    pub hinted: Vec<bool>,
    pub call_mark: Vec<u64>,
    pub touch_step: Vec<u64>,
    pub lru: Lru,
}

impl LayerTable {
    pub fn new(n_blocks: u32, n_slots: u32, n_ring: u32) -> LayerTable {
        let slots = n_slots as usize;
        LayerTable {
            slot_of_block: vec![NIL; n_blocks as usize],
            block_of_slot: vec![NIL; slots],
            in_flight: vec![false; slots],
            hinted: vec![false; slots],
            call_mark: vec![0; slots],
            touch_step: vec![0; slots],
            lru: Lru::new(n_ring, n_slots),
        }
    }

    pub fn resident_slot(&self, block: u32) -> Option<u32> {
        match self.slot_of_block[block as usize] {
            NIL => None,
            slot => Some(slot),
        }
    }

    /// Gives `slot` to `block` as the most recently used, with a read in flight into it when `loading`.
    pub fn bind(&mut self, slot: u32, block: u32, step: u64, call: u64, loading: bool) {
        let s = slot as usize;
        let old = self.block_of_slot[s];
        if old != NIL {
            self.slot_of_block[old as usize] = NIL;
        }
        self.slot_of_block[block as usize] = slot;
        self.block_of_slot[s] = block;
        self.in_flight[s] = loading;
        self.hinted[s] = false;
        self.call_mark[s] = call;
        self.touch_step[s] = step;
        self.lru.touch(slot);
    }

    /// Forgets the block in `slot` and makes the slot the next victim.
    pub fn release(&mut self, slot: u32) {
        let s = slot as usize;
        let block = self.block_of_slot[s];
        if block != NIL {
            self.slot_of_block[block as usize] = NIL;
        }
        self.block_of_slot[s] = NIL;
        self.in_flight[s] = false;
        self.hinted[s] = false;
        self.lru.demote(slot);
    }

    pub fn reset(&mut self) {
        self.slot_of_block.fill(NIL);
        self.block_of_slot.fill(NIL);
        self.in_flight.fill(false);
        self.hinted.fill(false);
        self.call_mark.fill(0);
        self.touch_step.fill(0);
        self.lru.reset();
    }
}
