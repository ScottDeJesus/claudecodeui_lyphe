//! kvt_commit: write-behind of completed ring blocks and the per-step accounting.

use crate::error::KvtResult;
use crate::ring::SlotState;
use crate::store::Store;

impl Store {
    /// After the step's compute: writes every ring block whose cells are all written (the partial
    /// tail stays), reaps finished writes and adds `step_us` to the current lookahead mode's total.
    pub fn commit(&mut self, step_us: u64) -> KvtResult<()> {
        let full = self.full_block_mask();
        for rank in 0..self.ring.len() {
            let slot = self.ring.slot_at(rank);
            let entry = &self.ring.slots[slot as usize];
            if entry.state == SlotState::Dirty && entry.written_mask == full {
                self.submit_ring_write(slot);
            }
        }
        let submitted = self.kick_io();
        let reaped = self.reap_io();
        self.account_step(step_us);
        submitted?;
        reaped?;
        self.take_io_error()
    }

    fn account_step(&mut self, step_us: u64) {
        let tokens = u64::from(self.begun_cells);
        if tokens == 1 {
            let mode = usize::from(self.lookahead_at(self.stats.tokens));
            self.stats.steps[mode].tokens += 1;
            self.stats.steps[mode].micros += step_us;
        }
        self.stats.tokens += tokens;
        self.begun_cells = 0;
        self.step += 1;
    }
}
