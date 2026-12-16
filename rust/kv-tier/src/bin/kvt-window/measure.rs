//! Depth steps against a running server, and the sizing that keeps a start beside the 4 GiB the house keeps free.

use serde_json::{json, Value};

use crate::compare::{Observed, Server};
use crate::depth::{self, Needle};
use crate::memory::{self, mib};
use crate::report::kv_tier_stats;
use crate::run::Session;
use crate::server::LlamaServer;
use crate::Result;

/// The deepest context, up to `wanted`, that Qwen4's weights, `extra_bytes` and `per_token` a token fit beside the
/// 4 GiB the house keeps free; a shorter context means fewer steps, never a refused start.
pub fn fit_context(label: &str, per_token: u64, extra_bytes: u64, wanted: u64, floor: u64) -> Result<u64> {
    let available = memory::mem_available_bytes()?;
    let fixed = memory::QWEN4_WEIGHT_BYTES + extra_bytes;
    memory::fit_depth(available, fixed, per_token, wanted, floor).ok_or_else(|| {
        format!(
            "{label} not started: MemAvailable {} MiB cannot hold even a context of {floor} tokens and keep 4096 MiB free",
            mib(available)
        )
        .into()
    })
}

/// The steps a context of `context` tokens can hold with `write` tokens written after the deepest.
pub fn steps_within(steps: &[usize], context: u64, write: u32) -> Vec<usize> {
    let limit = context.saturating_sub(u64::from(write));
    steps.iter().copied().filter(|&s| s as u64 <= limit).collect()
}

/// Each step lands in results.jsonl with the box's memory and the tier's stats line, and is kept for the comparisons.
/// The first step whose first token is not finite ends the run of steps: a broken value stays in the context, so deeper
/// steps on this server measure nothing. The caller ends the server.
pub fn measure_server(
    session: &mut Session,
    server: &LlamaServer,
    kind: Server,
    steps: &[usize],
    write: u32,
    needle: Needle,
) -> Result<()> {
    let bytes = std::fs::read(session.window.text_path())?;
    let text = String::from_utf8_lossy(&bytes);
    let prompts = depth::prepare(&session.http, &server.base, &text, needle)?;
    let mut stopped_at = None;
    let results = &mut session.results;
    let observed = &mut session.observed;
    depth::measure(&session.http, &server.base, &prompts, steps, write, needle, &mut |record| {
        let stats = kv_tier_stats(&server.log);
        let mut line = record.to_json();
        line["gtt_mib"] = json!(mib(memory::gtt_used_bytes()?));
        line["mem_available_mib"] = json!(mib(memory::mem_available_bytes()?));
        line["kv_tier_stats"] = stats.clone().unwrap_or(Value::Null);
        results.append(kind.depth_step(), line)?;
        observed.push(Observed { server: kind, record: record.clone(), stats });
        if !record.finite {
            stopped_at = Some(record.tokens);
        }
        Ok(())
    })?;
    match stopped_at {
        Some(tokens) => session.record(
            &format!("{}-stopped", kind.tag()),
            json!({"server": kind.label(), "tokens": tokens, "reason": "the first written token's probabilities are not numbers; deeper steps skipped"}),
        ),
        None => Ok(()),
    }
}
