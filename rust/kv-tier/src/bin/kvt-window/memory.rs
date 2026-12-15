//! What the box has free, and whether a launch fits beside the 4 GiB the house keeps free (MAN-434).

use std::fs;

use crate::Result;

pub const HEADROOM_BYTES: u64 = 4 << 30;
const DEPTH_GRANULE_TOKENS: u64 = 1024;
const MEMINFO: &str = "/proc/meminfo";
const DRM_DIR: &str = "/sys/class/drm";

// Estimates for the launch guard; every step records the measured MemAvailable and GTT beside them.
/// The stand-in's 585 MiB file plus the runtime.
pub const STANDIN_RESIDENT_BYTES: u64 = 768 << 20;
/// llama-perplexity keeps every token's logits of a batch: n_vocab f32s, with Qwen4's vocabulary of 262,144 as the ceiling.
pub const PERPLEXITY_BYTES_PER_TOKEN: u64 = 4 * 262_144 + (16 << 10);
/// Qwen4's weights, pinned GTT: llama-chat's unit comment puts the whole at about 10.5 GB with a 131072 cache
/// (the cache is counted per token below), and the weights at about 7 GB.
pub const QWEN4_WEIGHT_BYTES: u64 = 7680 << 20;
/// Ten attention layers, K and V at 1 KiB a row, f16, plus the indexer's keys.
pub const TIER_OFF_BYTES_PER_TOKEN: u64 = 24 << 10;
/// With the tier the attention rows leave the card: what stays is the indexer's keys.
pub const TIER_ON_BYTES_PER_TOKEN: u64 = 4 << 10;
pub const TIER_POOL_BYTES: u64 = 400 << 20;

pub fn mem_available_bytes() -> Result<u64> {
    let text = fs::read_to_string(MEMINFO).map_err(|e| format!("reading {MEMINFO}: {e}"))?;
    let line = text.lines().find(|l| l.starts_with("MemAvailable:")).ok_or("no MemAvailable in /proc/meminfo")?;
    let kib: u64 = line.split_whitespace().nth(1).ok_or("MemAvailable has no value")?.parse()?;
    Ok(kib * 1024)
}

/// mem_info_gtt_used of the first card that has one.
pub fn gtt_used_bytes() -> Result<u64> {
    let entries = fs::read_dir(DRM_DIR).map_err(|e| format!("reading {DRM_DIR}: {e}"))?;
    let mut cards: Vec<String> = entries
        .filter_map(|entry| entry.ok()?.file_name().into_string().ok())
        .filter(|name| name.strip_prefix("card").is_some_and(|rest| rest.chars().all(|c| c.is_ascii_digit())))
        .collect();
    cards.sort();
    for card in cards {
        if let Ok(text) = fs::read_to_string(format!("{DRM_DIR}/{card}/device/mem_info_gtt_used")) {
            return Ok(text.trim().parse()?);
        }
    }
    Err(format!("no {DRM_DIR}/card*/device/mem_info_gtt_used").into())
}

pub fn mib(bytes: u64) -> u64 {
    bytes >> 20
}

/// Refuses a model start that would leave less than 4 GiB available.
pub fn check_start(label: &str, available: u64, needed: u64) -> Result<()> {
    if available >= needed + HEADROOM_BYTES {
        return Ok(());
    }
    Err(format!(
        "{label} not started: MemAvailable {} MiB, it needs about {} MiB and 4096 MiB must stay free",
        mib(available),
        mib(needed)
    )
    .into())
}

/// The deepest context, at most `wanted`, a run of `fixed` bytes plus `per_token` a token fits;
/// None when even `floor` would leave less than 4 GiB.
pub fn fit_depth(available: u64, fixed: u64, per_token: u64, wanted: u64, floor: u64) -> Option<u64> {
    let usable = available.checked_sub(HEADROOM_BYTES + fixed)?;
    let fit = (usable / per_token).min(wanted);
    let depth = fit - fit % DEPTH_GRANULE_TOKENS;
    (depth >= floor).then_some(depth)
}
