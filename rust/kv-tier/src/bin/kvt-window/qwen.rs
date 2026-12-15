//! Steps 4 to 6 of the window: Qwen4 with the tier off, the tier's unit, and Qwen4 with the tier on.

use serde_json::{json, Value};

use crate::depth::{self, Needle, StepRecord};
use crate::launch::{CHAT_PORT, SERVER_HOST};
use crate::memory::{self, mib};
use crate::report::{bench_rows, compare_runs, kv_tier_stats, log_tail, read_log};
use crate::run::{server_base, Session};
use crate::server::{run_command, wait_health, LlamaServer};
use crate::Result;

pub const TIER_OFF_STEPS: [usize; 4] = [8_192, 32_768, 65_536, 100_000];
const TIER_OFF_WRITE: u32 = 32;
pub const TIER_ON_STEPS: [usize; 6] = [65_536, 100_000, 131_072, 262_144, 393_216, 520_000];
pub const TIER_ON_WRITE: u32 = 64;
/// The step both runs share, where the first token's top-10 and the greedy tokens are compared.
const COMPARED_DEPTH: usize = 100_000;

/// Step 4: Qwen4 as llama-chat runs it, on the new build; then what a second token per step costs.
pub fn tier_off(session: &mut Session) -> Result<()> {
    let floor = TIER_OFF_STEPS[0] as u64 + u64::from(TIER_OFF_WRITE);
    let wanted = session.window.chat_context_tokens();
    let context = fit_context("qwen-tier-off", memory::TIER_OFF_BYTES_PER_TOKEN, 0, wanted, floor)?;
    let server = LlamaServer::start(&session.window.qwen_off_server(context), &session.window.log_dir(), &server_base())?;
    let delta = memory::gtt_used_bytes()?.saturating_sub(session.baseline_gtt);
    session.chat_gtt_delta = Some(delta);
    session.record("4-loaded", json!({"gtt_delta_mib": mib(delta), "ctx": context, "mem_available_mib": mib(memory::mem_available_bytes()?)}))?;
    let steps = steps_within(&TIER_OFF_STEPS, context, TIER_OFF_WRITE);
    let records = measure_server(session, &server, "4-depth", &steps, TIER_OFF_WRITE, Needle::Planted)?;
    session.tier_off_compared = records.into_iter().find(|r| r.tokens == COMPARED_DEPTH);
    let ended = server.stop()?;
    session.record("4-ended", json!({"exit": ended}))?;
    batched_bench(session)
}

fn batched_bench(session: &mut Session) -> Result<()> {
    session.require_memory("batched-bench", memory::QWEN4_WEIGHT_BYTES)?;
    let finished = run_command(&session.window.batched_bench(), &session.window.log_dir())?;
    let output = read_log(&finished.log);
    let rows = bench_rows(&output);
    if finished.code != Some(0) || rows.is_empty() {
        return Err(format!("llama-batched-bench exited {:?}:\n{}", finished.code, log_tail(&finished.log, 12)).into());
    }
    session.record("4-bench", json!({"rows": rows}))
}

/// Step 5: the tier's unit as the house would run it. The unit is stopped whatever happened.
pub fn unit(session: &mut Session) -> Result<()> {
    let context = session.window.tier_context_tokens();
    let needed = memory::QWEN4_WEIGHT_BYTES + context * memory::TIER_ON_BYTES_PER_TOKEN + memory::TIER_POOL_BYTES;
    session.require_memory("llama-chat-tier", needed)?;
    let log_dir = session.window.log_dir();
    let started = run_command(&session.window.unit_start(), &log_dir)?;
    let measured = measure_unit(session, started.code, &started.log);
    let stopped = run_command(&session.window.unit_stop(), &log_dir)?;
    let mut line = measured?;
    line["stop_exit"] = json!(stopped.code);
    session.record("5-unit", line)
}

/// `systemctl start` returns once ExecStartPost, the headroom check, has passed; a failed one is the answer.
fn measure_unit(session: &Session, start_exit: Option<i32>, start_log: &std::path::Path) -> Result<Value> {
    if start_exit != Some(0) {
        return Err(format!("systemctl start exited {start_exit:?}:\n{}", log_tail(start_log, 12)).into());
    }
    wait_health(&format!("http://{SERVER_HOST}:{CHAT_PORT}"), "llama-chat-tier", || Ok(()))?;
    let delta = memory::gtt_used_bytes()?.saturating_sub(session.baseline_gtt);
    let chat_delta = session.chat_gtt_delta;
    Ok(json!({
        "health": "ok", "headroom": "passed",
        "gtt_delta_mib": mib(delta),
        "llama_chat_gtt_delta_mib_at_131072": chat_delta.map(mib),
        "margin_under_llama_chat_mib": chat_delta.map(|c| mib(c) as i64 - mib(delta) as i64),
        "mem_available_mib": mib(memory::mem_available_bytes()?),
    }))
}

/// Step 6: the deepest step, last of all. Written tokens leave the cache before the next step (kvt_truncate).
pub fn tier_on(session: &mut Session) -> Result<()> {
    let floor = TIER_ON_STEPS[0] as u64 + u64::from(TIER_ON_WRITE);
    let wanted = session.window.tier_context_tokens();
    let context = fit_context("qwen-tier-on", memory::TIER_ON_BYTES_PER_TOKEN, memory::TIER_POOL_BYTES, wanted, floor)?;
    let server = LlamaServer::start(&session.window.qwen_tier_server(context), &session.window.log_dir(), &server_base())?;
    let log = server.log.clone();
    let steps = steps_within(&TIER_ON_STEPS, context, TIER_ON_WRITE);
    let records = measure_server(session, &server, "6-depth", &steps, TIER_ON_WRITE, Needle::Asked)?;
    if let (Some(off), Some(on)) = (&session.tier_off_compared, records.iter().find(|r| r.tokens == COMPARED_DEPTH)) {
        // A smaller context can make the compared depth the last step, which ends in the question: not step 4's prompt.
        let verdict = if on.asked_needle {
            json!({"skipped": format!("step {COMPARED_DEPTH} was the last step and carried the question, so its prompt is not step 4's")})
        } else {
            compare_runs(off, on)
        };
        session.record("6-compare", verdict)?;
    }
    let ended = server.stop()?;
    session.record("6-final", json!({"exit": ended, "kv_tier_stats": kv_tier_stats(&log)}))
}

/// The deepest context, up to `wanted`, that Qwen4's weights, `extra_bytes` and `per_token` a token fit beside the
/// 4 GiB the house keeps free; a shorter context means fewer steps, never a refused start.
fn fit_context(label: &str, per_token: u64, extra_bytes: u64, wanted: u64, floor: u64) -> Result<u64> {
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
fn steps_within(steps: &[usize], context: u64, write: u32) -> Vec<usize> {
    let limit = context.saturating_sub(u64::from(write));
    steps.iter().copied().filter(|&s| s as u64 <= limit).collect()
}

/// Depth steps against a running server; each lands in results.jsonl with the box's memory and the tier's stats line.
fn measure_server(
    session: &mut Session,
    server: &LlamaServer,
    step: &str,
    steps: &[usize],
    write: u32,
    needle: Needle,
) -> Result<Vec<StepRecord>> {
    let bytes = std::fs::read(session.window.text_path())?;
    let text = String::from_utf8_lossy(&bytes);
    let prompts = depth::prepare(&session.http, &server.base, &text, needle)?;
    let mut kept = Vec::new();
    let results = &mut session.results;
    depth::measure(&session.http, &server.base, &prompts, steps, write, needle, &mut |record| {
        let mut line = record.to_json();
        line["gtt_mib"] = json!(mib(memory::gtt_used_bytes()?));
        line["mem_available_mib"] = json!(mib(memory::mem_available_bytes()?));
        line["kv_tier_stats"] = kv_tier_stats(&server.log).unwrap_or(Value::Null);
        results.append(step, line)?;
        kept.push(record.clone());
        Ok(())
    })?;
    Ok(kept)
}
