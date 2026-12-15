//! kvt_map: row lists to pool rows, every block resident when it returns.

use std::time::Instant;

use crate::error::{KvtError, KvtResult};
use crate::pool::NIL;
use crate::store::{MapScratch, Store};

#[derive(Default)]
struct Counts {
    distinct: u64,
    hits: u64,
    hint_hits: u64,
}

impl Store {
    /// Maps a row list (negative entries are padding and pass through) to pool rows. Blocks are
    /// deduplicated, a victim is taken per miss, every read goes out in one batch, and a block a
    /// hint already put in flight is awaited, not read again.
    pub fn map(&mut self, layer: u32, cells: &[i32], rows_out: &mut [i32]) -> KvtResult<()> {
        self.check_layer(layer)?;
        if rows_out.len() < cells.len() {
            return Err(KvtError::invalid("kvt_map: rows_out is shorter than cells"));
        }
        let mut scratch = std::mem::take(&mut self.scratch);
        scratch.misses.clear();
        scratch.awaited.clear();
        let result = self.map_with(layer, cells, rows_out, &mut scratch);
        self.scratch = scratch;
        result
    }

    fn map_with(&mut self, layer: u32, cells: &[i32], rows_out: &mut [i32], scratch: &mut MapScratch) -> KvtResult<()> {
        let call = self.begin_call();
        let mut counts = Counts::default();
        self.classify_blocks(layer, cells, call, &mut counts, scratch)?;
        let missed = scratch.misses.len() as u64;
        let assigned = self.assign_victims(layer, call, &counts, scratch);
        self.kick_io()?;
        let stats = &mut self.stats.layers[layer as usize];
        stats.maps += 1;
        stats.blocks += counts.distinct;
        stats.hits += counts.hits;
        stats.hint_hits += counts.hint_hits;
        stats.misses += missed;
        assigned?;
        self.await_blocks(layer, scratch)?;
        self.fill_rows(layer, cells, rows_out)
    }

    /// Pass one: finds every distinct block's place, touching hits so they cannot be victims.
    fn classify_blocks(&mut self, layer: u32, cells: &[i32], call: u64, counts: &mut Counts, scratch: &mut MapScratch) -> KvtResult<()> {
        let step = self.step;
        for &cell in cells {
            if cell < 0 {
                continue;
            }
            let (block, _) = self.split_cell(cell)?;
            if self.block_mark[block as usize] == call {
                continue;
            }
            self.block_mark[block as usize] = call;
            counts.distinct += 1;
            if self.ring.slot_of(block).is_some() {
                counts.hits += 1;
                continue;
            }
            let table = &mut self.layers[layer as usize];
            let Some(slot) = table.resident_slot(block) else {
                scratch.misses.push(block);
                continue;
            };
            let s = slot as usize;
            if table.hinted[s] {
                counts.hint_hits += 1;
                table.hinted[s] = false;
            } else {
                counts.hits += 1;
            }
            table.call_mark[s] = call;
            table.touch_step[s] = step;
            table.lru.touch(slot);
            if table.in_flight[s] {
                scratch.awaited.push(slot);
            }
        }
        Ok(())
    }

    /// Pass two: a victim per miss, never a slot named in this call or with I/O in flight.
    fn assign_victims(&mut self, layer: u32, call: u64, counts: &Counts, scratch: &mut MapScratch) -> KvtResult<()> {
        let step = self.step;
        for &block in &scratch.misses {
            let table = &mut self.layers[layer as usize];
            let victim = table.lru.victim(|slot| table.call_mark[slot as usize] == call || table.in_flight[slot as usize]);
            let Some(slot) = victim else {
                return Err(KvtError::new(
                    libc::ENOSPC,
                    format!(
                        "kvt_map layer {layer}: {} distinct blocks ({} hits, {} misses), the pool has no victim for block {block}; \
                         chunking should make this impossible",
                        counts.distinct,
                        counts.hits + counts.hint_hits,
                        scratch.misses.len()
                    ),
                ));
            };
            table.bind(slot, block, step, call, true);
            scratch.awaited.push(slot);
            self.submit_read(layer, block, slot);
        }
        Ok(())
    }

    /// Waits on io_uring completions until every block this call needs has landed.
    fn await_blocks(&mut self, layer: u32, scratch: &mut MapScratch) -> KvtResult<()> {
        let started = Instant::now();
        let mut waited = false;
        loop {
            let table = &self.layers[layer as usize];
            scratch.awaited.retain(|&slot| table.in_flight[slot as usize]);
            if scratch.awaited.is_empty() {
                break;
            }
            waited = true;
            self.wait_step()?;
        }
        if waited {
            self.add_read_wait(layer, started);
        }
        self.take_io_error()
    }

    fn fill_rows(&self, layer: u32, cells: &[i32], rows_out: &mut [i32]) -> KvtResult<()> {
        let cells_per_block = self.cfg.cells_per_block;
        let table = &self.layers[layer as usize];
        for (i, &cell) in cells.iter().enumerate() {
            if cell < 0 {
                rows_out[i] = cell;
                continue;
            }
            let (block, offset) = self.split_cell(cell)?;
            let slot = self.ring.slot_of(block).unwrap_or(table.slot_of_block[block as usize]);
            if slot == NIL {
                return Err(KvtError::new(libc::EIO, format!("kvt_map layer {layer}: block {block} is not resident after its read")));
            }
            rows_out[i] = (slot * cells_per_block + offset) as i32;
        }
        Ok(())
    }
}
