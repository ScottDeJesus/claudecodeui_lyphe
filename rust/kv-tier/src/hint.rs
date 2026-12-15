//! kvt_hint: reads for blocks a later map is expected to name, started without waiting.

use crate::error::{KvtError, KvtResult};
use crate::store::Store;

impl Store {
    /// For each block neither resident nor in flight, takes a victim untouched in this step and the
    /// last, submits its read and returns at once. At most hint_blocks_max reads per call; a call
    /// that runs out of victims simply starts fewer.
    pub fn hint(&mut self, layer: u32, cells: &[i32]) -> KvtResult<()> {
        self.check_layer(layer)?;
        let call = self.begin_call();
        let step = self.step;
        let mut started = 0u32;
        for &cell in cells {
            if cell < 0 {
                continue;
            }
            if started >= self.cfg.hint_blocks_max {
                break;
            }
            let (block, _) = self.split_cell(cell)?;
            if self.block_mark[block as usize] == call {
                continue;
            }
            self.block_mark[block as usize] = call;
            if self.ring.slot_of(block).is_some() {
                continue;
            }
            let table = &mut self.layers[layer as usize];
            if table.resident_slot(block).is_some() {
                continue;
            }
            let victim = table.lru.victim(|slot| table.in_flight[slot as usize] || table.touch_step[slot as usize] + 1 >= step);
            let Some(slot) = victim else {
                break;
            };
            table.bind(slot, block, step, call, true);
            table.hinted[slot as usize] = true;
            self.submit_read(layer, block, slot);
            started += 1;
        }
        self.kick_io()?;
        self.reap_io()?;
        self.take_io_error().map_err(|e| KvtError::new(e.errno, format!("kvt_hint layer {layer}: {}", e.message)))
    }
}
