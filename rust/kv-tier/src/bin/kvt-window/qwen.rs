//! Steps 4 to 7 of the window: the tier's unit, llama-chat's own build, the new build with the tier off, and the new
//! build with the tier on.

use serde_json::{json, Value};

use crate::compare::Server;
use crate::depth::Needle;
use crate::launch::{Launch, Window, CHAT_PORT, SERVER_HOST};
use crate::measure::{fit_context, measure_server, steps_within};
use crate::memory::{self, mib};
use crate::report::{bench_rows, kv_tier_stats, log_tail, read_log};
use crate::run::Session;
use crate::server::wait_health;
use crate::Result;

pub const CHAT_BUILD_STEPS: [usize; 2] = [65_536, 100_000];
pub const TIER_OFF_STEPS: [usize; 4] = [8_192, 32_768, 65_536, 100_000];
/// Tokens written at each step of the two servers without the tier.
pub const DEPTH_WRITE: u32 = 32;
pub const TIER_ON_STEPS: [usize; 3] = [65_536, 100_000, 131_072];
pub const TIER_ON_WRITE: u32 = 64;
/// The shortest context step 7 starts at: its first step and the tokens written after it.
pub const TIER_ON_FLOOR_TOKENS: u64 = TIER_ON_STEPS[0] as u64 + TIER_ON_WRITE as u64;

/// Step 4: the tier's unit as the house would run it. The unit is stopped whatever happened.
pub fn unit(session: &mut Session) -> Result<()> {
    let context = session.window.tier_context_tokens();
    let needed = memory::QWEN4_WEIGHT_BYTES + context * memory::TIER_ON_BYTES_PER_TOKEN + memory::TIER_POOL_BYTES;
    session.require_memory("llama-chat-tier", needed)?;
    let start = session.window.unit_start();
    let started = session.run_tool(&start)?;
    let measured = measure_unit(session, started.code, &started.log);
    let stop = session.window.unit_stop();
    let stopped = session.run_tool(&stop)?;
    let mut line = measured?;
    line["stop_exit"] = json!(stopped.code);
    session.record("4-unit", line)
}

/// `systemctl start` returns once ExecStartPost, the headroom check, has passed; a failed one is the answer.
fn measure_unit(session: &Session, start_exit: Option<i32>, start_log: &std::path::Path) -> Result<Value> {
    if start_exit != Some(0) {
        return Err(format!("systemctl start exited {start_exit:?}:\n{}", log_tail(start_log, 12)).into());
    }
    wait_health(&format!("http://{SERVER_HOST}:{CHAT_PORT}"), "llama-chat-tier", || Ok(()))?;
    let delta = memory::gtt_used_bytes()?.saturating_sub(session.baseline_gtt);
    Ok(json!({
        "health": "ok", "headroom": "passed", "gtt_delta_mib": mib(delta),
        "mem_available_mib": mib(memory::mem_available_bytes()?),
    }))
}

/// Step 5: llama-chat's own build, the base of comparison.
pub fn chat_build(session: &mut Session) -> Result<()> {
    let wanted = session.window.chat_context_tokens();
    depth_stage(session, Server::ChatBuild, &CHAT_BUILD_STEPS, Window::chat_server, wanted)
}

/// Step 6: the new build with the tier off and row lists off, then what a second sequence costs.
pub fn tier_off(session: &mut Session) -> Result<()> {
    let wanted = session.window.chat_context_tokens();
    let depth = depth_stage(session, Server::TierOff, &TIER_OFF_STEPS, Window::qwen_off_server, wanted);
    let bench = batched_bench(session);
    depth.and(bench)
}

/// A server on the window's port, depth steps over the same text with 32 tokens written, then ended through its handle.
fn depth_stage(
    session: &mut Session,
    kind: Server,
    steps: &[usize],
    launch: fn(&Window, u64) -> Launch,
    wanted_context: u64,
) -> Result<()> {
    let tag = kind.tag();
    let floor = steps[0] as u64 + u64::from(DEPTH_WRITE);
    let context = fit_context(kind.label(), memory::TIER_OFF_BYTES_PER_TOKEN, 0, wanted_context, floor)?;
    let launch = launch(&session.window, context);
    let server = session.start_server(&launch)?;
    let delta = memory::gtt_used_bytes()?.saturating_sub(session.baseline_gtt);
    let loaded = json!({"gtt_delta_mib": mib(delta), "ctx": context, "mem_available_mib": mib(memory::mem_available_bytes()?)});
    session.record(&format!("{tag}-loaded"), loaded)?;
    let reachable = steps_within(steps, context, DEPTH_WRITE);
    measure_server(session, &server, kind, &reachable, DEPTH_WRITE, Needle::Planted)?;
    let ended = server.stop()?;
    session.record(&format!("{tag}-ended"), json!({"exit": ended}))
}

fn batched_bench(session: &mut Session) -> Result<()> {
    session.require_memory("batched-bench", memory::QWEN4_WEIGHT_BYTES)?;
    let launch = session.window.batched_bench();
    let finished = session.run_tool(&launch)?;
    let rows = bench_rows(&read_log(&finished.log));
    if finished.code != Some(0) || rows.is_empty() {
        return Err(format!("llama-batched-bench exited {:?}:\n{}", finished.code, log_tail(&finished.log, 12)).into());
    }
    session.record("6-bench", json!({"rows": rows}))
}

/// Step 7: the deepest step, last of all. Written tokens leave the cache before the next step (kvt_truncate).
/// The comparisons and the lookahead A/B are made from what landed, at the end of the run.
pub fn tier_on(session: &mut Session) -> Result<()> {
    let wanted = session.window.tier_context_tokens();
    let context = fit_context("qwen-tier-on", memory::TIER_ON_BYTES_PER_TOKEN, memory::TIER_POOL_BYTES, wanted, TIER_ON_FLOOR_TOKENS)?;
    let launch = session.window.qwen_tier_server(context);
    let server = session.start_server(&launch)?;
    let log = server.log.clone();
    let steps = steps_within(&TIER_ON_STEPS, context, TIER_ON_WRITE);
    measure_server(session, &server, Server::TierOn, &steps, TIER_ON_WRITE, Needle::Asked)?;
    let ended = server.stop()?;
    session.record("7-final", json!({"exit": ended, "kv_tier_stats": kv_tier_stats(&log)}))
}
