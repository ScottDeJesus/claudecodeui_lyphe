//! kvt_truncate and kvt_clear: the suffix of cells that goes away.

use crate::error::{KvtError, KvtResult};
use crate::ring::SlotState;
use crate::store::Store;

impl Store {
    /// Cells >= cell0 are gone. A block that keeps only some of its cells becomes the ring's tail,
    /// brought in from the read cache or the file when it is no longer in the ring.
    pub fn truncate(&mut self, cell0: i32) -> KvtResult<()> {
        let cell0 = u32::try_from(cell0).map_err(|_| KvtError::invalid(format!("kvt_truncate: cell {cell0} is negative")))?;
        self.drain_io()?;
        let cells_per_block = self.cfg.cells_per_block;
        let partial_block = cell0 / cells_per_block;
        let kept_cells = cell0 % cells_per_block;
        let first_dropped = partial_block + u32::from(kept_cells > 0);
        let old_top = self.top_block;
        self.drop_blocks_from(first_dropped);
        if kept_cells > 0 && partial_block < old_top {
            self.make_partial_tail(partial_block, kept_cells)?;
        }
        Ok(())
    }

    /// Forgets every cell. The stats are kept.
    pub fn clear(&mut self) -> KvtResult<()> {
        self.drain_io()?;
        self.ring.clear();
        for table in &mut self.layers {
            table.reset();
        }
        self.top_block = 0;
        self.begun_cells = 0;
        Ok(())
    }

    fn drop_blocks_from(&mut self, first: u32) {
        while self.ring.newest_block().is_some_and(|block| block >= first) {
            self.ring.pop_back();
        }
        let top = self.top_block;
        for table in &mut self.layers {
            for block in first..top {
                if let Some(slot) = table.resident_slot(block) {
                    table.release(slot);
                }
            }
        }
        self.top_block = self.top_block.min(first);
    }

    fn make_partial_tail(&mut self, block: u32, kept_cells: u32) -> KvtResult<()> {
        let kept_mask = (1u32 << kept_cells) - 1;
        let slot = match self.ring.slot_of(block) {
            Some(slot) => slot,
            None => {
                let slot = self.allocate_ring_block(block, block)?;
                self.load_block_into_ring(block, slot)?;
                slot
            }
        };
        let entry = &mut self.ring.slots[slot as usize];
        entry.written_mask = if entry.written_mask == 0 { kept_mask } else { entry.written_mask & kept_mask };
        entry.state = SlotState::Dirty;
        self.top_block = self.top_block.max(block + 1);
        Ok(())
    }

    /// Fills a ring slot with a block's pages, from the read cache when resident, else from the file.
    fn load_block_into_ring(&mut self, block: u32, slot: u32) -> KvtResult<()> {
        for layer in 0..self.cfg.n_layers {
            let table = &mut self.layers[layer as usize];
            match table.resident_slot(block) {
                Some(cached) => {
                    self.pool.copy_slot(layer, cached, slot);
                    table.release(cached);
                }
                None => {
                    table.in_flight[slot as usize] = true;
                    self.submit_read(layer, block, slot);
                }
            }
        }
        self.drain_io()
    }
}
