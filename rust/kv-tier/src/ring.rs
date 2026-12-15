//! The write ring: slots [0, n_ring) at the same index in every layer, a step's new cells,
//! and the hand-over of a block to the read caches when the ring comes round to its slot.

use crate::error::{KvtError, KvtResult};
use crate::pool::NIL;
use crate::store::Store;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SlotState {
    /// Not on the file, or changed since.
    Dirty,
    Writing,
    Clean,
}

#[derive(Clone, Copy, Debug)]
pub struct RingSlot {
    pub block: u32,
    /// Bit i set once cell i of the block has been given a row.
    pub written_mask: u32,
    pub state: SlotState,
    pub writes_left: u32,
}

/// Blocks in ascending order from the oldest at `head`; a slot is reused when the ring comes round.
pub struct Ring {
    pub slots: Vec<RingSlot>,
    head: u32,
    len: u32,
    slot_of_block: Vec<u32>,
}

impl Ring {
    pub fn new(capacity: u32, n_blocks: u32) -> Ring {
        let empty = RingSlot { block: NIL, written_mask: 0, state: SlotState::Clean, writes_left: 0 };
        Ring { slots: vec![empty; capacity as usize], head: 0, len: 0, slot_of_block: vec![NIL; n_blocks as usize] }
    }

    pub fn capacity(&self) -> u32 {
        self.slots.len() as u32
    }

    pub fn len(&self) -> u32 {
        self.len
    }

    pub fn slot_of(&self, block: u32) -> Option<u32> {
        match self.slot_of_block[block as usize] {
            NIL => None,
            slot => Some(slot),
        }
    }

    /// The slot of the `rank`-th oldest block.
    pub fn slot_at(&self, rank: u32) -> u32 {
        (self.head + rank) % self.capacity()
    }

    pub fn oldest_block(&self) -> Option<u32> {
        (self.len > 0).then(|| self.slots[self.head as usize].block)
    }

    pub fn newest_block(&self) -> Option<u32> {
        (self.len > 0).then(|| self.slots[self.slot_at(self.len - 1) as usize].block)
    }

    /// Precondition: len < capacity.
    pub fn push_back(&mut self, block: u32) -> u32 {
        debug_assert!(self.len < self.capacity());
        let slot = self.slot_at(self.len);
        self.slots[slot as usize] = RingSlot { block, written_mask: 0, state: SlotState::Dirty, writes_left: 0 };
        self.slot_of_block[block as usize] = slot;
        self.len += 1;
        slot
    }

    pub fn pop_front(&mut self) {
        let slot = self.head;
        self.forget(slot);
        self.head = (self.head + 1) % self.capacity();
        self.len -= 1;
    }

    pub fn pop_back(&mut self) {
        let slot = self.slot_at(self.len - 1);
        self.forget(slot);
        self.len -= 1;
    }

    pub fn clear(&mut self) {
        while self.len > 0 {
            self.pop_back();
        }
    }

    pub fn write_done(&mut self, slot: u32, succeeded: bool) {
        let entry = &mut self.slots[slot as usize];
        entry.writes_left = entry.writes_left.saturating_sub(1);
        if !succeeded {
            entry.state = SlotState::Dirty;
        } else if entry.writes_left == 0 && entry.state == SlotState::Writing {
            entry.state = SlotState::Clean;
        }
    }

    fn forget(&mut self, slot: u32) {
        let block = self.slots[slot as usize].block;
        if block != NIL {
            self.slot_of_block[block as usize] = NIL;
        }
        self.slots[slot as usize].block = NIL;
        self.slots[slot as usize].written_mask = 0;
    }
}

impl Store {
    /// Gives the step's new cells ring rows, identical in every layer. Waits for a write still
    /// out on a ring slot it reuses.
    pub fn begin(&mut self, cells: &[i32], rows_out: &mut [i32]) -> KvtResult<()> {
        if rows_out.len() < cells.len() {
            return Err(KvtError::invalid("kvt_begin: rows_out is shorter than cells"));
        }
        let cells_per_block = self.cfg.cells_per_block;
        let mut first_block = u32::MAX;
        for &cell in cells {
            first_block = first_block.min(self.split_cell(cell)?.0);
        }
        for (i, &cell) in cells.iter().enumerate() {
            let (block, offset) = self.split_cell(cell)?;
            let slot = match self.ring.slot_of(block) {
                Some(slot) => slot,
                None => self.allocate_ring_block(block, first_block)?,
            };
            self.wait_out_write(slot)?;
            let entry = &mut self.ring.slots[slot as usize];
            entry.written_mask |= 1 << offset;
            entry.state = SlotState::Dirty;
            rows_out[i] = (slot * cells_per_block + offset) as i32;
        }
        self.begun_cells += cells.len() as u32;
        Ok(())
    }

    /// Takes the next ring slot for `block`, retiring the oldest block when the ring is full.
    /// `protect_from` is the first block of the current call, which must not be retired.
    pub(crate) fn allocate_ring_block(&mut self, block: u32, protect_from: u32) -> KvtResult<u32> {
        if let Some(newest) = self.ring.newest_block() {
            if block < newest {
                return Err(KvtError::invalid(format!("block {block} is behind the ring's newest block {newest}: only a suffix of cells can be written")));
            }
        }
        if self.ring.len() == self.ring.capacity() {
            let oldest = self.ring.oldest_block().unwrap_or(NIL);
            if oldest >= protect_from {
                return Err(KvtError::new(
                    libc::ENOSPC,
                    format!("the write ring of {} slots is too small for this step (block {oldest} is still needed)", self.ring.capacity()),
                ));
            }
            self.retire_oldest_ring_block()?;
        }
        self.top_block = self.top_block.max(block + 1);
        Ok(self.ring.push_back(block))
    }

    /// Writes the oldest ring block if it is not on the file yet, then copies it into each
    /// layer's read cache as the most recently used and frees its ring slot.
    fn retire_oldest_ring_block(&mut self) -> KvtResult<()> {
        let oldest_slot = self.ring.slot_at(0);
        let block = self.ring.slots[oldest_slot as usize].block;
        self.wait_out_write(oldest_slot)?;
        if self.ring.slots[oldest_slot as usize].state == SlotState::Dirty {
            self.submit_ring_write(oldest_slot);
            self.wait_out_write(oldest_slot)?;
        }
        for layer in 0..self.cfg.n_layers {
            self.copy_ring_block_into_cache(layer, oldest_slot, block);
        }
        self.ring.pop_front();
        Ok(())
    }

    fn copy_ring_block_into_cache(&mut self, layer: u32, ring_slot: u32, block: u32) {
        let step = self.step;
        let table = &mut self.layers[layer as usize];
        let target = match table.resident_slot(block) {
            Some(slot) if table.in_flight[slot as usize] => None,
            Some(slot) => Some(slot),
            None => table.lru.victim(|slot| table.in_flight[slot as usize]),
        };
        // No victim only means the block is read back from the file when it is next named.
        if let Some(slot) = target {
            table.bind(slot, block, step, 0, false);
            self.pool.copy_slot(layer, ring_slot, slot);
        }
    }

    /// Submits one write per layer for a ring block.
    pub(crate) fn submit_ring_write(&mut self, slot: u32) {
        let block = self.ring.slots[slot as usize].block;
        for layer in 0..self.cfg.n_layers {
            self.submit_write(layer, block, slot);
        }
        let entry = &mut self.ring.slots[slot as usize];
        entry.state = SlotState::Writing;
        entry.writes_left = self.cfg.n_layers;
    }

    /// Returns once no write is out on the ring slot.
    pub(crate) fn wait_out_write(&mut self, slot: u32) -> KvtResult<()> {
        if self.ring.slots[slot as usize].state != SlotState::Writing {
            return Ok(());
        }
        self.kick_io()?;
        while self.ring.slots[slot as usize].state == SlotState::Writing {
            self.wait_step()?;
        }
        self.take_io_error()
    }
}
