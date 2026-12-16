//! Steps 2 and 3, the window's gates: the stand-in on the Radeon with the tier on, then Qwen4 loaded by hand on the
//! tier build. Either failing ends the window at once, so llama-chat is back within minutes.

use std::env;
use std::path::PathBuf;

use serde_json::{json, Value};

use crate::launch::Perplexity;
use crate::measure::fit_context;
use crate::memory::{self, mib};
use crate::qwen::TIER_ON_FLOOR_TOKENS;
use crate::report::{log_tail, perplexity_series, read_log};
use crate::run::Session;
use crate::{source, Result};

/// llama.cpp's source tree under the home folder, the text the patches phase measured on.
const SOURCE_TREE: &str = ".cache/llama-tier/src";
pub const PERPLEXITY_WANTED_DEPTH: u64 = 131_072;
const PERPLEXITY_FLOOR_DEPTH: u64 = 8_192;
const PERPLEXITY_RELATIVE_TOLERANCE: f64 = 1e-3;
const FAILURE_LOG_LINES: usize = 12;

pub fn source_tree() -> PathBuf {
    PathBuf::from(env::var("HOME").unwrap_or_default()).join(SOURCE_TREE)
}

/// The depth llama-perplexity can run at with the MemAvailable now, None when even the shallowest cannot.
pub fn standin_depth() -> Result<Option<u64>> {
    let available = memory::mem_available_bytes()?;
    Ok(memory::fit_depth(
        available,
        memory::STANDIN_RESIDENT_BYTES,
        memory::PERPLEXITY_BYTES_PER_TOKEN,
        PERPLEXITY_WANTED_DEPTH,
        PERPLEXITY_FLOOR_DEPTH,
    ))
}

/// The tier's perplexities on Vulkan0 against the CPU's, chunk by chunk.
pub struct PerplexityVerdict {
    pub same_chunk_count: bool,
    pub all_finite: bool,
    pub max_relative_difference: f64,
}

impl PerplexityVerdict {
    pub fn judge(cpu: &[f64], tier: &[f64]) -> PerplexityVerdict {
        let worst = cpu.iter().zip(tier).map(|(a, b)| (a - b).abs() / a.abs().max(f64::MIN_POSITIVE)).fold(0.0, f64::max);
        PerplexityVerdict {
            same_chunk_count: cpu.len() == tier.len(),
            all_finite: !cpu.is_empty() && !tier.is_empty() && cpu.iter().chain(tier).all(|v| v.is_finite()),
            max_relative_difference: worst,
        }
    }

    pub fn passes(&self) -> bool {
        self.same_chunk_count && self.all_finite && self.max_relative_difference <= PERPLEXITY_RELATIVE_TOLERANCE
    }

    fn to_json(&self, depth: u64, cpu: &[f64], tier: &[f64]) -> Value {
        json!({
            "depth": depth, "cpu": cpu, "vulkan_tier": tier, "chunks_equal_count": self.same_chunk_count,
            "finite": self.all_finite, "max_relative_difference": self.max_relative_difference,
            "tolerance": PERPLEXITY_RELATIVE_TOLERANCE, "within_tolerance": self.passes(),
        })
    }

    fn describe(&self) -> String {
        format!(
            "same chunk count {}, all finite {}, worst relative difference {} against {PERPLEXITY_RELATIVE_TOLERANCE}",
            self.same_chunk_count, self.all_finite, self.max_relative_difference
        )
    }
}

/// Gate 2: llama-perplexity on Vulkan0 with the tier exits 0 with finite values within 1e-3 of the CPU's, then the
/// stand-in's server at the tier's context shows the GTT it takes. This is the step both earlier windows died in.
pub fn standin(session: &mut Session) -> Result<()> {
    let text = session.window.text_path();
    if !text.exists() {
        source::concatenate(&source_tree(), &text)?;
    }
    let depth = standin_depth()?
        .ok_or("MemAvailable cannot hold even the shallowest perplexity and keep 4 GiB free")?;
    let cpu = perplexity(session, depth, Perplexity::CpuTierOff)?;
    let tier = perplexity(session, depth, Perplexity::VulkanTierOn)?;
    let verdict = PerplexityVerdict::judge(&cpu, &tier);
    session.record("2-gate-standin-perplexity", verdict.to_json(depth, &cpu, &tier))?;
    if !verdict.passes() {
        return Err(format!("the tier's perplexities on Vulkan0 are not finite and within {PERPLEXITY_RELATIVE_TOLERANCE} of the CPU's: {}", verdict.describe()).into());
    }
    standin_gtt(session)
}

fn perplexity(session: &mut Session, depth: u64, mode: Perplexity) -> Result<Vec<f64>> {
    let launch = session.window.perplexity(depth, mode);
    let finished = session.run_tool(&launch)?;
    if finished.code != Some(0) {
        return Err(format!("llama-perplexity exited {:?}:\n{}", finished.code, log_tail(&finished.log, FAILURE_LOG_LINES)).into());
    }
    let series = perplexity_series(&read_log(&finished.log));
    if series.is_empty() {
        return Err(format!("llama-perplexity printed no chunk values:\n{}", log_tail(&finished.log, FAILURE_LOG_LINES)).into());
    }
    Ok(series)
}

/// The stand-in on the card at the tier's context: the memory the card gives up for it.
fn standin_gtt(session: &mut Session) -> Result<()> {
    let context = session.window.standin_context_tokens();
    let needed = memory::STANDIN_RESIDENT_BYTES + context * memory::TIER_ON_BYTES_PER_TOKEN + memory::TIER_POOL_BYTES;
    session.require_memory("standin-server", needed)?;
    let launch = session.window.standin_server();
    let server = session.start_server(&launch)?;
    let gtt = memory::gtt_used_bytes()?;
    let line = json!({"gtt_mib": mib(gtt), "gtt_delta_mib": mib(gtt.saturating_sub(session.baseline_gtt)), "ctx": context});
    let ended = server.stop()?;
    session.record("2-gate-standin-gtt", line)?;
    session.record("2-gate-standin-ended", json!({"exit": ended}))
}

/// Gate 3: Qwen4 on the tier build, by hand, with the tier unit's own ExecStart on the window's port and lookahead ab.
/// A build that cannot load Qwen4 shows it here in under a minute; through the unit the same failure holds the card
/// for the five minutes llama-chat-headroom waits for /health.
pub fn qwen_by_hand(session: &mut Session) -> Result<()> {
    let wanted = session.window.tier_context_tokens();
    let context = fit_context("qwen-gate", memory::TIER_ON_BYTES_PER_TOKEN, memory::TIER_POOL_BYTES, wanted, TIER_ON_FLOOR_TOKENS)?;
    let launch = session.window.qwen_tier_server(context);
    let server = session.start_server(&launch)?;
    let gtt = memory::gtt_used_bytes()?;
    let line = json!({
        "health": "ok", "ctx": context, "lookahead": "ab", "gtt_mib": mib(gtt),
        "gtt_delta_mib": mib(gtt.saturating_sub(session.baseline_gtt)),
        "mem_available_mib": mib(memory::mem_available_bytes()?),
    });
    let ended = server.stop()?;
    session.record("3-gate-qwen", line)?;
    session.record("3-gate-qwen-ended", json!({"exit": ended}))
}
