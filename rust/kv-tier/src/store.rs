//! The store: the file, the pool, the ring, the per-layer caches and the io_uring behind them.

use std::cell::RefCell;
use std::ffi::{c_char, CString};

use crate::config::{Config, LookaheadMode};
use crate::error::{KvtError, KvtResult};
use crate::file::BackingFile;
use crate::io::{Completion, Io};
use crate::pool::{LayerTable, Pool};
use crate::ring::Ring;
use crate::stats::Stats;

/// Mode 2 flips lookahead on and off this often, counted in committed tokens.
const AB_PERIOD_TOKENS: u64 = 32;

/// Working lists of kvt_map, kept between calls so a map allocates nothing.
#[derive(Default)]
pub(crate) struct MapScratch {
    pub misses: Vec<u32>,
    pub awaited: Vec<u32>,
}

pub struct Store {
    pub(crate) cfg: Config,
    pub(crate) file: BackingFile,
    pub(crate) pool: Pool,
    pub(crate) io: Io,
    pub(crate) layers: Vec<LayerTable>,
    pub(crate) ring: Ring,
    pub(crate) stats: Stats,
    pub(crate) scratch: MapScratch,
    pub(crate) completions: Vec<Completion>,
    pub(crate) deferred_error: Option<KvtError>,
    /// Stamps every map and hint call; a slot marked with the current id is named by it.
    pub(crate) call_id: u64,
    /// Counts commits; a hint spares slots touched in this step and the last.
    pub(crate) step: u64,
    /// One past the highest block begun since the last clear or truncate.
    pub(crate) top_block: u32,
    pub(crate) begun_cells: u32,
    pub(crate) block_mark: Vec<u64>,
    last_error: RefCell<CString>,
}

impl Store {
    pub fn open(cfg: Config) -> KvtResult<Store> {
        cfg.validate()?;
        let file = BackingFile::create(&cfg)?;
        let pool = Pool::new(&cfg)?;
        let io = Io::new(file.fd(), cfg.queue_depth).map_err(|e| KvtError::from_io("cannot set up io_uring", &e))?;
        let n_blocks = cfg.n_blocks();
        let layers = (0..cfg.n_layers).map(|_| LayerTable::new(n_blocks, cfg.n_slots, cfg.n_ring)).collect();
        Ok(Store {
            ring: Ring::new(cfg.n_ring, n_blocks),
            stats: Stats::new(cfg.n_layers),
            block_mark: vec![0; n_blocks as usize],
            cfg,
            file,
            pool,
            io,
            layers,
            scratch: MapScratch::default(),
            completions: Vec::new(),
            deferred_error: None,
            call_id: 0,
            // Starts at 2 so slots never touched (stamp 0) are not mistaken for recent ones.
            step: 2,
            top_block: 0,
            begun_cells: 0,
            last_error: RefCell::new(CString::default()),
        })
    }

    pub fn config(&self) -> &Config {
        &self.cfg
    }

    pub fn pool_base(&self) -> (*mut u8, usize) {
        (self.pool.base(), self.pool.bytes())
    }

    pub fn pool_k(&self, layer: u32) -> Option<*mut u8> {
        (layer < self.cfg.n_layers).then(|| self.pool.k_ptr(layer, 0))
    }

    pub fn pool_v(&self, layer: u32) -> Option<*mut u8> {
        (layer < self.cfg.n_layers).then(|| self.pool.v_ptr(layer, 0))
    }

    /// Row count of every tiered K and V tensor.
    pub fn rows(&self) -> i32 {
        (self.cfg.n_slots * self.cfg.cells_per_block) as i32
    }

    pub fn lookahead_active(&self) -> bool {
        self.lookahead_at(self.stats.tokens)
    }

    pub(crate) fn lookahead_at(&self, committed_tokens: u64) -> bool {
        match self.cfg.lookahead {
            LookaheadMode::Off => false,
            LookaheadMode::On => true,
            LookaheadMode::Ab => (committed_tokens / AB_PERIOD_TOKENS) % 2 == 1,
        }
    }

    /// Row-list groups one cut can always hold: what the read cache has room for beside the
    /// hints, at the worst case of a group, between 1 and n_groups.
    pub fn chunk_groups(&self, n_groups: u32) -> u32 {
        let cache_slots = self.cfg.n_slots - self.cfg.n_ring - self.cfg.hint_blocks_max;
        (cache_slots / self.cfg.cut_blocks_max.max(1)).clamp(1, n_groups.max(1))
    }

    pub fn set_error(&self, message: &str) {
        let clean: String = message.chars().filter(|&c| c != '\0').collect();
        *self.last_error.borrow_mut() = CString::new(clean).unwrap_or_default();
    }

    /// Valid until the next error is set.
    pub fn last_error_ptr(&self) -> *const c_char {
        self.last_error.borrow().as_ptr()
    }

    pub(crate) fn begin_call(&mut self) -> u64 {
        self.call_id += 1;
        self.call_id
    }

    pub(crate) fn split_cell(&self, cell: i32) -> KvtResult<(u32, u32)> {
        match u32::try_from(cell) {
            Ok(c) if c < self.cfg.n_cells => Ok((c / self.cfg.cells_per_block, c % self.cfg.cells_per_block)),
            _ => Err(KvtError::invalid(format!("cell {cell} is outside the context of {} cells", self.cfg.n_cells))),
        }
    }

    pub(crate) fn check_layer(&self, layer: u32) -> KvtResult<()> {
        if layer < self.cfg.n_layers {
            return Ok(());
        }
        Err(KvtError::invalid(format!("layer {layer} is outside the {} tiered layers", self.cfg.n_layers)))
    }

    pub(crate) fn full_block_mask(&self) -> u32 {
        u32::MAX >> (u32::BITS - self.cfg.cells_per_block)
    }
}

impl Drop for Store {
    fn drop(&mut self) {
        // The kernel may still be moving data into the pool; wait before the pool is unmapped.
        while self.io.pending() > 0 {
            if let Err(err) = self.wait_step() {
                eprintln!("kv-tier: closing with a transfer still failing: {err}");
                break;
            }
        }
    }
}
