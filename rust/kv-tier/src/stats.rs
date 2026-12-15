//! Counters and the stats line of interface A.

use crate::config::MIB;
use crate::store::Store;

#[derive(Clone, Copy, Debug, Default)]
pub struct LayerStats {
    pub maps: u64,
    pub blocks: u64,
    pub hits: u64,
    pub misses: u64,
    pub hint_hits: u64,
    pub reads: u64,
    pub read_bytes: u64,
    pub read_wait_ns: u64,
    pub writes: u64,
    pub write_bytes: u64,
}

/// Decode steps (one token) summed per lookahead mode.
#[derive(Clone, Copy, Debug, Default)]
pub struct StepTotals {
    pub tokens: u64,
    pub micros: u64,
}

pub struct Stats {
    pub layers: Vec<LayerStats>,
    /// Committed tokens, prefill included.
    pub tokens: u64,
    /// Index 0 is lookahead off, 1 is on.
    pub steps: [StepTotals; 2],
}

impl Stats {
    pub fn new(n_layers: u32) -> Stats {
        Stats { layers: vec![LayerStats::default(); n_layers as usize], tokens: 0, steps: [StepTotals::default(); 2] }
    }
}

impl Store {
    pub fn layer_stats(&self, layer: u32) -> Option<LayerStats> {
        self.stats.layers.get(layer as usize).copied()
    }

    /// Blocks read from the file for maps and hints so far, all layers.
    pub fn reads_total(&self) -> u64 {
        self.stats.layers.iter().map(|l| l.reads).sum()
    }

    pub fn misses_total(&self) -> u64 {
        self.stats.layers.iter().map(|l| l.misses).sum()
    }

    pub fn stats_json(&self) -> String {
        let cfg = &self.cfg;
        let mut out = format!(
            "{{\"tokens\":{},\"pool_mib\":{},\"slots\":{},\"ring\":{},\"lookahead\":\"{}\",\"layers\":[",
            self.stats.tokens,
            self.pool.bytes() as u64 / MIB,
            cfg.n_slots,
            cfg.n_ring,
            cfg.lookahead.label()
        );
        for (i, l) in self.stats.layers.iter().enumerate() {
            if i > 0 {
                out.push(',');
            }
            out.push_str(&format!(
                "{{\"maps\":{},\"blocks\":{},\"hits\":{},\"misses\":{},\"hint_hits\":{},\"reads\":{},\"read_mib\":{:.2},\"read_wait_ms\":{:.3},\"writes\":{},\"write_mib\":{:.2}}}",
                l.maps,
                l.blocks,
                l.hits,
                l.misses,
                l.hint_hits,
                l.reads,
                l.read_bytes as f64 / MIB as f64,
                l.read_wait_ns as f64 / 1e6,
                l.writes,
                l.write_bytes as f64 / MIB as f64
            ));
        }
        out.push_str(&format!(
            "],\"steps\":{{\"off\":{},\"on\":{}}}}}",
            step_json(&self.stats.steps[0]),
            step_json(&self.stats.steps[1])
        ));
        out
    }
}

fn step_json(totals: &StepTotals) -> String {
    let ms_per_token = if totals.tokens == 0 { 0.0 } else { totals.micros as f64 / 1000.0 / totals.tokens as f64 };
    format!("{{\"tokens\":{},\"ms_per_token\":{:.3}}}", totals.tokens, ms_per_token)
}
