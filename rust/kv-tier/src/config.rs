//! The store's configuration, its checks and the floor under the pool size.

use std::path::PathBuf;

use crate::error::{KvtError, KvtResult};

pub const MIB: u64 = 1 << 20;
/// O_DIRECT needs buffers, offsets and lengths in multiples of this.
pub const DIRECT_IO_ALIGN: u32 = 4096;
const MAX_QUEUE_DEPTH: u32 = 4096;
const MAX_CELLS_PER_BLOCK: u32 = 32;
const MIN_RING_SLOTS: u32 = 2;

/// Whether a QSA layer's row list is predicted one attention layer ahead.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LookaheadMode {
    Off,
    On,
    /// Alternates off and on every 32 committed tokens, to measure both in one run.
    Ab,
}

impl LookaheadMode {
    pub fn from_code(code: u32) -> Option<LookaheadMode> {
        match code {
            0 => Some(LookaheadMode::Off),
            1 => Some(LookaheadMode::On),
            2 => Some(LookaheadMode::Ab),
            _ => None,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            LookaheadMode::Off => "off",
            LookaheadMode::On => "on",
            LookaheadMode::Ab => "ab",
        }
    }
}

#[derive(Clone, Debug)]
pub struct Config {
    pub dir: PathBuf,
    pub name: String,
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
    pub lookahead: LookaheadMode,
}

impl Config {
    pub fn page_bytes_k(&self) -> usize {
        (self.cells_per_block * self.row_bytes_k) as usize
    }

    pub fn page_bytes_v(&self) -> usize {
        (self.cells_per_block * self.row_bytes_v) as usize
    }

    /// One (layer, block) record in the backing file: the K page then the V page.
    pub fn record_bytes(&self) -> u64 {
        (self.page_bytes_k() + self.page_bytes_v()) as u64
    }

    pub fn n_blocks(&self) -> u32 {
        self.n_cells.div_ceil(self.cells_per_block)
    }

    /// Fewest pool slots per layer that can never leave a map or a hint without a victim.
    pub fn floor_slots(&self) -> u64 {
        u64::from(self.n_ring) + u64::from(self.cut_blocks_max) + u64::from(self.hint_blocks_max)
    }

    pub fn floor_mib(&self) -> u64 {
        (self.floor_slots() * u64::from(self.n_layers) * self.record_bytes()).div_ceil(MIB)
    }

    pub fn pool_bytes(&self) -> u64 {
        u64::from(self.n_slots) * u64::from(self.n_layers) * self.record_bytes()
    }

    pub fn validate(&self) -> KvtResult<()> {
        if self.n_layers == 0 || self.cells_per_block == 0 || self.cells_per_block > MAX_CELLS_PER_BLOCK {
            return Err(KvtError::invalid(format!(
                "n_layers {} and cells_per_block {} must be at least 1, and cells_per_block at most {MAX_CELLS_PER_BLOCK}",
                self.n_layers, self.cells_per_block
            )));
        }
        for (label, row_bytes) in [("K", self.row_bytes_k), ("V", self.row_bytes_v)] {
            let page = u64::from(self.cells_per_block) * u64::from(row_bytes);
            if page == 0 || page % u64::from(DIRECT_IO_ALIGN) != 0 {
                return Err(KvtError::invalid(format!(
                    "a block's {label} page is {page} bytes; cells_per_block * row_bytes must be a non-zero multiple of {DIRECT_IO_ALIGN}"
                )));
            }
        }
        if self.n_cells == 0 || i32::try_from(self.n_cells).is_err() {
            return Err(KvtError::invalid(format!("n_cells {} must be between 1 and {}", self.n_cells, i32::MAX)));
        }
        if self.n_ring < MIN_RING_SLOTS || !(1..=MAX_QUEUE_DEPTH).contains(&self.queue_depth) {
            return Err(KvtError::invalid(format!(
                "n_ring {} must be at least {MIN_RING_SLOTS} and queue_depth {} between 1 and {MAX_QUEUE_DEPTH}",
                self.n_ring, self.queue_depth
            )));
        }
        self.check_pool_size()
    }

    fn check_pool_size(&self) -> KvtResult<()> {
        if u64::from(self.n_slots) < self.floor_slots() {
            return Err(KvtError::invalid(format!(
                "the pool of {} slots per layer ({} MiB) is under the floor of {} slots ({} MiB): n_ring {} + cut_blocks_max {} + hint_blocks_max {}; give it at least {} MiB",
                self.n_slots,
                self.pool_bytes() / MIB,
                self.floor_slots(),
                self.floor_mib(),
                self.n_ring,
                self.cut_blocks_max,
                self.hint_blocks_max,
                self.floor_mib()
            )));
        }
        let rows = u64::from(self.n_slots) * u64::from(self.cells_per_block);
        if i32::try_from(rows).is_err() || usize::try_from(self.pool_bytes()).is_err() {
            return Err(KvtError::invalid(format!("{} slots of {} cells overflow the row numbering", self.n_slots, self.cells_per_block)));
        }
        Ok(())
    }
}
