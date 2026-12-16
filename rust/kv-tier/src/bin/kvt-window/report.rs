//! The results file, and what is read out of a server's log and the tools' output.

use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Map, Value};

use crate::Result;

const RESULTS_FILE: &str = "results.jsonl";
const KV_TIER_PREFIX: &str = "kv-tier: ";

/// `results.jsonl`, appended one line at a time so a run cut short keeps what it reached.
pub struct ResultsLog {
    file: File,
}

impl ResultsLog {
    /// A results.jsonl already in `dir` is first moved aside, so a run never mixes its lines with an earlier one's.
    pub fn open(dir: &Path) -> Result<ResultsLog> {
        fs::create_dir_all(dir).map_err(|e| format!("creating {}: {e}", dir.display()))?;
        if let Some(aside) = move_results_aside(dir)? {
            eprintln!("kvt-window: the earlier {RESULTS_FILE} is now {}", aside.display());
        }
        let path = dir.join(RESULTS_FILE);
        let file = OpenOptions::new().create(true).append(true).open(&path)
            .map_err(|e| format!("opening {}: {e}", path.display()))?;
        Ok(ResultsLog { file })
    }

    pub fn append(&mut self, step: &str, mut record: Value) -> Result<()> {
        let at_unix = SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs();
        record["step"] = json!(step);
        record["at_unix"] = json!(at_unix);
        writeln!(self.file, "{record}")?;
        self.file.sync_data()?;
        Ok(())
    }
}

/// Moves `results.jsonl` to `results-run<N>.jsonl`, N the next free number; None when there was none.
pub fn move_results_aside(dir: &Path) -> Result<Option<PathBuf>> {
    let current = dir.join(RESULTS_FILE);
    if !current.exists() {
        return Ok(None);
    }
    let mut run = 1;
    while dir.join(format!("results-run{run}.jsonl")).exists() {
        run += 1;
    }
    let aside = dir.join(format!("results-run{run}.jsonl"));
    fs::rename(&current, &aside).map_err(|e| format!("moving {} to {}: {e}", current.display(), aside.display()))?;
    Ok(Some(aside))
}

pub fn read_log(path: &Path) -> String {
    fs::read(path).map(|bytes| String::from_utf8_lossy(&bytes).into_owned()).unwrap_or_default()
}

pub fn log_tail(path: &Path, lines: usize) -> String {
    let text = read_log(path);
    let all: Vec<&str> = text.lines().collect();
    all[all.len().saturating_sub(lines)..].join("\n")
}

/// The last `kv-tier: {...}` line the server logged (every 256 tokens, at clear and at close).
pub fn kv_tier_stats(log: &Path) -> Option<Value> {
    let text = read_log(log);
    let line = text.lines().rev().find(|l| l.contains(KV_TIER_PREFIX))?;
    let json = &line[line.find(KV_TIER_PREFIX)? + KV_TIER_PREFIX.len()..];
    serde_json::Deserializer::from_str(json).into_iter::<Value>().next()?.ok()
}

/// llama-perplexity's running estimates: the `[n]value` pairs, one per chunk, in order. A value that is not a
/// number (`nan`, `-nan`, `inf`) is kept as one, so the gate sees it instead of a series with a hole.
pub fn perplexity_series(output: &str) -> Vec<f64> {
    let mut series = Vec::new();
    for piece in output.split('[').skip(1) {
        let Some((index, rest)) = piece.split_once(']') else { continue };
        if index.is_empty() || !index.chars().all(|c| c.is_ascii_digit()) {
            continue;
        }
        let number: String = rest.chars().take_while(|c| c.is_ascii_alphanumeric() || ".-+".contains(*c)).collect();
        if let Ok(value) = number.parse::<f64>() {
            series.push(value);
        }
    }
    series
}

/// The rows of llama-batched-bench's markdown table, each as an object keyed by its header.
pub fn bench_rows(output: &str) -> Vec<Value> {
    let mut header: Vec<String> = Vec::new();
    let mut rows = Vec::new();
    for line in output.lines().filter(|l| l.trim_start().starts_with('|')) {
        let cells: Vec<&str> = line.split('|').map(str::trim).filter(|c| !c.is_empty()).collect();
        if cells.first() == Some(&"PP") {
            header = cells.iter().map(|c| c.to_string()).collect();
            continue;
        }
        let numbers: Vec<f64> = cells.iter().filter_map(|c| c.parse().ok()).collect();
        if !header.is_empty() && numbers.len() == header.len() {
            let row: Map<String, Value> = header.iter().cloned().zip(numbers.into_iter().map(|n| json!(n))).collect();
            rows.push(Value::Object(row));
        }
    }
    rows
}
