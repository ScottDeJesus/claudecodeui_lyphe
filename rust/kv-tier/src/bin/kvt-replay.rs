//! kvt-replay <picks dump> <dir> <n_cells> <pool MiB>...
//!
//! Replays the spike's recorded picks (tools/ssdtier.cpp) through the store: fills a backing file of
//! n_cells through kvt_begin and kvt_commit, then for each pool size serves every step's layers in
//! order through kvt_map, each block as its four cells, and prints what ssdtier printed.

use std::collections::BTreeMap;
use std::fs::File;
use std::io::{BufReader, ErrorKind, Read};
use std::path::PathBuf;
use std::process::ExitCode;
use std::time::Instant;

use kv_tier::{Config, LookaheadMode, Store, MIB};

const ROW_BYTES: u32 = 1024;
const CELLS_PER_BLOCK: u32 = 4;
const RECORD_BYTES: u64 = 2 * (ROW_BYTES * CELLS_PER_BLOCK) as u64;
const QUEUE_DEPTH: u32 = 128;
/// The fill writes one block per step, so a ring of a few slots is enough and leaves the pool to the cache.
const FILL_RING_SLOTS: u32 = 6;

struct Pick {
    step: i32,
    layer: u32,
    start: usize,
    count: usize,
}

struct Dump {
    picks: Vec<Pick>,
    blocks: Vec<i32>,
    n_layers: u32,
    n_steps: i32,
    max_block: i32,
    max_count: usize,
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("kvt-replay: {message}");
            ExitCode::FAILURE
        }
    }
}

fn run() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.len() < 4 {
        return Err("usage: kvt-replay <picks dump> <dir> <n_cells> <pool MiB>...".into());
    }
    let dir = PathBuf::from(&args[1]);
    let asked_cells: u32 = args[2].parse().map_err(|e| format!("n_cells {:?}: {e}", args[2]))?;
    let pool_sizes = args[3..]
        .iter()
        .map(|a| a.parse::<u64>().map_err(|e| format!("pool size {a:?}: {e}")))
        .collect::<Result<Vec<u64>, String>>()?;
    let dump = Dump::read(&args[0])?;
    let n_cells = cells_covering(&dump, asked_cells);
    let n_blocks = n_cells / CELLS_PER_BLOCK;
    let file_gb = f64::from(n_blocks) * f64::from(dump.n_layers) * RECORD_BYTES as f64 / 1e9;
    println!(
        "{} steps, {} layers, highest block picked {}, file holds {} blocks per layer ({:.2} GB)",
        dump.n_steps, dump.n_layers, dump.max_block, n_blocks, file_gb
    );
    for pool_mib in pool_sizes {
        replay_one_pool(&dump, &dir, n_cells, pool_mib)?;
    }
    Ok(())
}

/// The dump can name blocks past the n_cells asked for (the spike's 40k run reaches cell 40,996);
/// the file then grows to hold them, and the notice says so.
fn cells_covering(dump: &Dump, asked_cells: u32) -> u32 {
    let needed = (dump.max_block as u32 + 1) * CELLS_PER_BLOCK;
    if needed <= asked_cells {
        return asked_cells;
    }
    eprintln!("kvt-replay: the dump names block {}, past {asked_cells} cells; the file holds {needed} cells", dump.max_block);
    needed
}

impl Dump {
    /// Per layer per written token: int32 step, int32 layer, int32 count, then count block numbers.
    fn read(path: &str) -> Result<Dump, String> {
        let file = File::open(path).map_err(|e| format!("cannot open {path}: {e}"))?;
        let mut reader = BufReader::with_capacity(1 << 20, file);
        let mut raw: Vec<(i32, i32, usize, usize)> = Vec::new();
        let mut blocks: Vec<i32> = Vec::new();
        let mut header = [0u8; 12];
        let mut bytes: Vec<u8> = Vec::new();
        loop {
            match reader.read_exact(&mut header) {
                Ok(()) => {}
                Err(e) if e.kind() == ErrorKind::UnexpectedEof => break,
                Err(e) => return Err(format!("reading {path}: {e}")),
            }
            let field = |i: usize| i32::from_le_bytes([header[4 * i], header[4 * i + 1], header[4 * i + 2], header[4 * i + 3]]);
            let count = usize::try_from(field(2)).map_err(|_| format!("{path}: a record has a negative count"))?;
            bytes.resize(count * 4, 0);
            match reader.read_exact(&mut bytes) {
                Ok(()) => {}
                Err(e) if e.kind() == ErrorKind::UnexpectedEof => break,
                Err(e) => return Err(format!("reading {path}: {e}")),
            }
            raw.push((field(0), field(1), blocks.len(), count));
            blocks.extend(bytes.chunks_exact(4).map(|b| i32::from_le_bytes([b[0], b[1], b[2], b[3]])));
        }
        let layer_index: BTreeMap<i32, u32> = raw.iter().map(|r| r.1).collect::<std::collections::BTreeSet<_>>().into_iter().enumerate().map(|(i, l)| (l, i as u32)).collect();
        let mut picks: Vec<Pick> = raw
            .iter()
            .map(|&(step, layer, start, count)| Pick { step, layer: layer_index[&layer], start, count })
            .collect();
        picks.sort_by_key(|p| (p.step, p.layer));
        Ok(Dump {
            n_steps: picks.last().map_or(0, |p| p.step + 1),
            max_block: blocks.iter().copied().max().unwrap_or(0),
            max_count: picks.iter().map(|p| p.count).max().unwrap_or(0),
            n_layers: layer_index.len() as u32,
            picks,
            blocks,
        })
    }
}

fn replay_one_pool(dump: &Dump, dir: &PathBuf, n_cells: u32, pool_mib: u64) -> Result<(), String> {
    let n_slots = (pool_mib * MIB / (u64::from(dump.n_layers) * RECORD_BYTES)) as u32;
    let cfg = Config {
        dir: dir.clone(),
        name: format!("replay-{pool_mib}"),
        n_layers: dump.n_layers,
        row_bytes_k: ROW_BYTES,
        row_bytes_v: ROW_BYTES,
        cells_per_block: CELLS_PER_BLOCK,
        n_cells,
        n_ring: FILL_RING_SLOTS,
        n_slots,
        cut_blocks_max: dump.max_count as u32,
        hint_blocks_max: 0,
        queue_depth: QUEUE_DEPTH,
        lookahead: LookaheadMode::Off,
    };
    let mut store = Store::open(cfg).map_err(|e| format!("pool {pool_mib} MiB: {e}"))?;
    let filled = Instant::now();
    fill(&mut store, n_cells)?;
    eprintln!("pool {pool_mib} MiB: wrote {n_cells} cells through kvt_begin/kvt_commit in {:.1} s", filled.elapsed().as_secs_f64());
    // The spike's hot set starts empty; the fill left the newest blocks cached.
    store.clear().map_err(|e| e.to_string())?;
    let result = measure(&mut store, dump)?;
    println!("{}", result.line(pool_mib, n_slots));
    Ok(())
}

fn fill(store: &mut Store, n_cells: u32) -> Result<(), String> {
    let mut rows = [0i32; CELLS_PER_BLOCK as usize];
    for first in (0..n_cells).step_by(CELLS_PER_BLOCK as usize) {
        let cells: Vec<i32> = (first..first + CELLS_PER_BLOCK).map(|c| c as i32).collect();
        store.begin(&cells, &mut rows).map_err(|e| format!("fill at cell {first}: {e}"))?;
        store.commit(0).map_err(|e| format!("fill at cell {first}: {e}"))?;
    }
    Ok(())
}

struct Measured {
    step_ms: Vec<f64>,
    layer_ms: Vec<f64>,
    step_reads: Vec<u64>,
}

fn measure(store: &mut Store, dump: &Dump) -> Result<Measured, String> {
    let mut out = Measured { step_ms: Vec::new(), layer_ms: Vec::new(), step_reads: Vec::new() };
    let mut cells: Vec<i32> = Vec::new();
    let mut rows: Vec<i32> = Vec::new();
    let mut next = 0;
    for step in 0..dump.n_steps {
        let (mut step_ms, reads_before) = (0.0, store.misses_total());
        while next < dump.picks.len() && dump.picks[next].step == step {
            let pick = &dump.picks[next];
            cells.clear();
            for &block in &dump.blocks[pick.start..pick.start + pick.count] {
                cells.extend((0..CELLS_PER_BLOCK as i32).map(|k| block * CELLS_PER_BLOCK as i32 + k));
            }
            rows.resize(cells.len(), 0);
            let started = Instant::now();
            store.map(pick.layer, &cells, &mut rows).map_err(|e| format!("step {step} layer {}: {e}", pick.layer))?;
            let layer_ms = started.elapsed().as_secs_f64() * 1e3;
            step_ms += layer_ms;
            out.layer_ms.push(layer_ms);
            next += 1;
        }
        out.step_ms.push(step_ms);
        out.step_reads.push(store.misses_total() - reads_before);
    }
    Ok(out)
}

impl Measured {
    fn line(&self, pool_mib: u64, n_slots: u32) -> String {
        let mut reads = self.step_reads.clone();
        reads.sort_unstable();
        let mut steps = self.step_ms.clone();
        steps.sort_by(f64::total_cmp);
        let mut layers = self.layer_ms.clone();
        layers.sort_by(f64::total_cmp);
        let mean_reads = reads.iter().sum::<u64>() as f64 / reads.len() as f64;
        let mean_ms = steps.iter().sum::<f64>() / steps.len() as f64;
        format!(
            "pool {pool_mib:>4} MiB ({n_slots:>5} slots/layer)  blocks read per token: mean {mean_reads:7.1} p90 {:5} max {:5}  |  ms per token: mean {mean_ms:6.2}  median {:6.2}  p90 {:6.2}  p99 {:6.2}  max {:6.2}  |  slowest single layer {:6.2} ms",
            reads[reads.len() * 9 / 10],
            reads[reads.len() - 1],
            quantile(&steps, 0.5),
            quantile(&steps, 0.9),
            quantile(&steps, 0.99),
            quantile(&steps, 1.0),
            quantile(&layers, 1.0)
        )
    }
}

fn quantile(sorted: &[f64], p: f64) -> f64 {
    sorted[usize::min(sorted.len() - 1, (sorted.len() as f64 * p) as usize)]
}
