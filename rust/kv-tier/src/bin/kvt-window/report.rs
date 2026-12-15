//! The results file, what is read out of a server's log and the tools' output, and the table.

use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Map, Value};

use crate::depth::StepRecord;
use crate::Result;

const RESULTS_FILE: &str = "results.jsonl";
const KV_TIER_PREFIX: &str = "kv-tier: ";
/// The house's gate for a first token's top-10 probabilities (MAN-434).
const TOP10_GATE: f64 = 0.05;
const GREEDY_COMPARED: usize = 32;
const TABLE_NOTE_CHARS: usize = 150;

/// `results.jsonl`, appended one line at a time so a run cut short keeps what it reached.
pub struct ResultsLog {
    file: File,
}

impl ResultsLog {
    pub fn open(dir: &Path) -> Result<ResultsLog> {
        fs::create_dir_all(dir).map_err(|e| format!("creating {}: {e}", dir.display()))?;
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

/// llama-perplexity's running estimates: the `[n]value` pairs, one per chunk, in order.
pub fn perplexity_series(output: &str) -> Vec<f64> {
    let mut series = Vec::new();
    for piece in output.split('[').skip(1) {
        let Some((index, rest)) = piece.split_once(']') else { continue };
        if index.is_empty() || !index.chars().all(|c| c.is_ascii_digit()) {
            continue;
        }
        let number: String = rest.chars().take_while(|c| c.is_ascii_digit() || ".-+eE".contains(*c)).collect();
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

/// test-backend-ops' verdict lines.
pub fn op_summary(output: &str) -> Vec<String> {
    output.lines().filter(|l| l.contains("tests passed") || l.contains("FAIL")).take(20).map(String::from).collect()
}

/// The first token's top-10 of the tier-off run against the tier-on run's, and the greedy tokens that agree.
pub fn compare_runs(off: &StepRecord, on: &StepRecord) -> Value {
    let probability_in = |record: &StepRecord, token: &str| {
        record.top10.iter().find(|t| t.token == token).map_or(0.0, |t| t.prob)
    };
    let tokens = off.top10.iter().chain(on.top10.iter()).map(|t| t.token.as_str());
    let max_difference = tokens
        .map(|token| (probability_in(off, token) - probability_in(on, token)).abs())
        .fold(0.0, f64::max);
    let compared = GREEDY_COMPARED.min(off.written.len()).min(on.written.len());
    let agreeing = (0..compared).filter(|&i| off.written[i] == on.written[i]).count();
    json!({
        "tokens": off.tokens,
        "top10_max_difference": max_difference,
        "top10_within_gate": max_difference <= TOP10_GATE,
        "gate": TOP10_GATE,
        "greedy_compared": compared,
        "greedy_agreeing": agreeing,
    })
}

/// `kvt-window table RESULTS.jsonl`: the depth steps as a table, every other step as one line.
pub fn table_cli(args: &[String]) -> Result<()> {
    let path = args.first().ok_or("table needs RESULTS.jsonl")?;
    let text = fs::read_to_string(path).map_err(|e| format!("reading {path}: {e}"))?;
    println!("| step | tokens | read t/s | write t/s | GTT MiB | MemAvail MiB | misses | ms/token off | ms/token on |");
    println!("|---|---|---|---|---|---|---|---|---|");
    for line in text.lines().filter(|l| !l.trim().is_empty()) {
        let record: Value = serde_json::from_str(line).map_err(|e| format!("{path}: bad line: {e}"))?;
        let step = record["step"].as_str().unwrap_or("?");
        if record["read_tps"].is_number() {
            println!("{}", depth_row(step, &record));
        } else {
            let note: String = record.to_string().chars().take(TABLE_NOTE_CHARS).collect();
            println!("| {step} | {note} |");
        }
    }
    Ok(())
}

fn depth_row(step: &str, record: &Value) -> String {
    let number = |value: &Value| value.as_f64().map_or("-".to_string(), |n| format!("{n:.2}"));
    let stats = &record["kv_tier_stats"];
    let misses: u64 = stats["layers"].as_array().into_iter().flatten().filter_map(|l| l["misses"].as_u64()).sum();
    format!(
        "| {step} | {} | {} | {} | {} | {} | {misses} | {} | {} |",
        record["tokens"], number(&record["read_tps"]), number(&record["write_tps"]), record["gtt_mib"],
        record["mem_available_mib"], number(&stats["steps"]["off"]["ms_per_token"]),
        number(&stats["steps"]["on"]["ms_per_token"]),
    )
}
