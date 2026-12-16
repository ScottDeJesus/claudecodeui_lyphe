//! The lookahead A/B of step 7: which mode wrote faster at the deepest finite step.

use serde_json::{json, Value};

use crate::compare::{Observed, Server};

/// ms per token of each mode over the deepest finite step (the difference of the stats lines logged by the end of it and
/// of the step before), else over the whole run when the step's own figures are missing; and the faster of the two.
/// The stats line is logged every 256 committed tokens, so a step's figures can lag its end by that many tokens.
pub fn summary(observed: &[Observed]) -> Option<Value> {
    let steps: Vec<&Observed> =
        observed.iter().filter(|o| o.server == Server::TierOn && o.record.finite && o.stats.is_some()).collect();
    let last = steps.last()?;
    let before = steps.len().checked_sub(2).map(|index| steps[index]);
    let at_step = |mode: &str| step_ms_per_token(last, before, mode);
    let cumulative = |mode: &str| totals(last.stats.as_ref()?, mode).filter(|(tokens, _)| *tokens > 0.0).map(|(t, ms)| ms / t);
    let (basis, off, on) = match (at_step("off"), at_step("on")) {
        (Some(off), Some(on)) => (Some("step"), Some(off), Some(on)),
        _ => match (cumulative("off"), cumulative("on")) {
            (Some(off), Some(on)) => (Some("cumulative"), Some(off), Some(on)),
            _ => (None, None, None),
        },
    };
    let faster = match (off, on) {
        (Some(off), Some(on)) => Some(if off <= on { "off" } else { "on" }),
        _ => None,
    };
    Some(json!({
        "tokens": last.record.tokens, "basis": basis, "faster": faster,
        "off_ms_per_token": off, "on_ms_per_token": on,
        "off_ms_per_token_cumulative": cumulative("off"), "on_ms_per_token_cumulative": cumulative("on"),
    }))
}

fn step_ms_per_token(last: &Observed, before: Option<&Observed>, mode: &str) -> Option<f64> {
    let (tokens, ms) = totals(last.stats.as_ref()?, mode)?;
    let (tokens_before, ms_before) = before.and_then(|o| totals(o.stats.as_ref()?, mode)).unwrap_or((0.0, 0.0));
    let step_tokens = tokens - tokens_before;
    (step_tokens > 0.0).then(|| (ms - ms_before) / step_tokens)
}

/// A mode's committed tokens and the milliseconds they took, from the stats line's `steps`.
fn totals(stats: &Value, mode: &str) -> Option<(f64, f64)> {
    let entry = &stats["steps"][mode];
    let tokens = entry["tokens"].as_f64()?;
    Some((tokens, tokens * entry["ms_per_token"].as_f64()?))
}
