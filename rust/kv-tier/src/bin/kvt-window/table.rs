//! `kvt-window table RESULTS.jsonl`: the depth steps as a table with the finite mark, every other step as one line,
//! then the comparisons of the three servers at 65536 and 100000.

use std::fs;

use serde_json::Value;

use crate::compare::{comparisons, is_finite_line, observed_from_lines, COMPARED_DEPTHS, TOP10_GATE};
use crate::Result;

const TABLE_NOTE_CHARS: usize = 150;
/// run writes these lines itself at its end; the table works them out again from the depth lines.
const DERIVED_STEP: &str = "7-compare";

pub fn table_cli(args: &[String]) -> Result<()> {
    let path = args.first().ok_or("table needs RESULTS.jsonl")?;
    let text = fs::read_to_string(path).map_err(|e| format!("reading {path}: {e}"))?;
    let mut lines = Vec::new();
    for line in text.lines().filter(|l| !l.trim().is_empty()) {
        lines.push(serde_json::from_str::<Value>(line).map_err(|e| format!("{path}: bad line: {e}"))?);
    }
    println!("| step | tokens | finite | read t/s | write t/s | GTT MiB | MemAvail MiB | misses | ms/token off | ms/token on |");
    println!("|---|---|---|---|---|---|---|---|---|---|");
    for record in &lines {
        let step = record["step"].as_str().unwrap_or("?");
        if step == DERIVED_STEP {
            continue;
        }
        if record["read_tps"].is_number() {
            println!("{}", depth_row(step, record));
        } else {
            let note: String = record.to_string().chars().take(TABLE_NOTE_CHARS).collect();
            println!("| {step} | {note} |");
        }
    }
    print_comparisons(&lines);
    Ok(())
}

fn depth_row(step: &str, record: &Value) -> String {
    let number = |value: &Value| value.as_f64().map_or("-".to_string(), |n| format!("{n:.2}"));
    let stats = &record["kv_tier_stats"];
    let misses: u64 = stats["layers"].as_array().into_iter().flatten().filter_map(|l| l["misses"].as_u64()).sum();
    let finite = if is_finite_line(record) { "yes" } else { "NO" };
    format!(
        "| {step} | {} | {finite} | {} | {} | {} | {} | {misses} | {} | {} |",
        record["tokens"], number(&record["read_tps"]), number(&record["write_tps"]), record["gtt_mib"],
        record["mem_available_mib"], number(&stats["steps"]["off"]["ms_per_token"]),
        number(&stats["steps"]["on"]["ms_per_token"]),
    )
}

/// Tier on against llama-chat's build first, then against the new build with the tier off, then the two builds.
fn print_comparisons(lines: &[Value]) {
    let found = comparisons(&observed_from_lines(lines));
    println!();
    if found.is_empty() {
        println!("comparisons: none (no two servers have a depth step at {COMPARED_DEPTHS:?})");
        return;
    }
    println!("| tokens | pair | top-10 max difference | within {TOP10_GATE} | greedy agreeing |");
    println!("|---|---|---|---|---|");
    for line in &found {
        let pair = line["pair"].as_str().unwrap_or("?");
        match line["skipped"].as_str() {
            Some(reason) => println!("| {} | {pair} | not compared: {reason} | | |", line["tokens"]),
            None => println!(
                "| {} | {pair} | {:.4} | {} | {} of {} |",
                line["tokens"], line["top10_max_difference"].as_f64().unwrap_or(f64::NAN), line["top10_within_gate"],
                line["greedy_agreeing"], line["greedy_compared"],
            ),
        }
    }
}
