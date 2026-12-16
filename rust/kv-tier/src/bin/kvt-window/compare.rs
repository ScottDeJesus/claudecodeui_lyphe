//! What the servers' depth steps say against each other: the first token's top-10 and the greedy tokens.

use serde_json::{json, Value};

use crate::depth::{StepRecord, TopToken};

/// The house's gate for a first token's top-10 probabilities (MAN-434).
pub const TOP10_GATE: f64 = 0.05;
const GREEDY_COMPARED: usize = 32;
/// The depths every server of the window reaches, where the comparisons are made.
pub const COMPARED_DEPTHS: [usize; 2] = [65_536, 100_000];

/// The three servers of steps 5 to 7.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Server {
    ChatBuild,
    TierOff,
    TierOn,
}

/// Every pair that can be made, the one the report leads with first.
const PAIRS: [(Server, Server); 3] =
    [(Server::TierOn, Server::ChatBuild), (Server::TierOn, Server::TierOff), (Server::TierOff, Server::ChatBuild)];

impl Server {
    /// The window's step number: it prefixes every line the server's steps write.
    pub fn tag(self) -> &'static str {
        match self {
            Server::ChatBuild => "5",
            Server::TierOff => "6",
            Server::TierOn => "7",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Server::ChatBuild => "llama-chat's build",
            Server::TierOff => "new build, tier off",
            Server::TierOn => "new build, tier on",
        }
    }

    pub fn depth_step(self) -> &'static str {
        match self {
            Server::ChatBuild => "5-depth",
            Server::TierOff => "6-depth",
            Server::TierOn => "7-depth",
        }
    }

    pub fn from_depth_step(step: &str) -> Option<Server> {
        [Server::ChatBuild, Server::TierOff, Server::TierOn].into_iter().find(|s| s.depth_step() == step)
    }
}

/// A depth step that landed, with the kv-tier stats line the server had logged by then.
pub struct Observed {
    pub server: Server,
    pub record: StepRecord,
    pub stats: Option<Value>,
}

/// One line per pair at each compared depth where both servers have a step: the comparison, or why it was not made.
pub fn comparisons(observed: &[Observed]) -> Vec<Value> {
    let mut found = Vec::new();
    for depth in COMPARED_DEPTHS {
        for (first, second) in PAIRS {
            let (Some(a), Some(b)) = (record_at(observed, first, depth), record_at(observed, second, depth)) else {
                continue;
            };
            let mut line = match unfit_reason(first, a).or_else(|| unfit_reason(second, b)) {
                Some(reason) => json!({"tokens": depth, "skipped": reason}),
                None => compare_records(a, b),
            };
            line["pair"] = json!(format!("{} vs {}", first.label(), second.label()));
            found.push(line);
        }
    }
    found
}

fn record_at(observed: &[Observed], server: Server, tokens: usize) -> Option<&StepRecord> {
    observed.iter().find(|o| o.server == server && o.record.tokens == tokens).map(|o| &o.record)
}

fn unfit_reason(server: Server, record: &StepRecord) -> Option<String> {
    if !record.finite {
        return Some(format!("{}: the first written token's probabilities are not numbers", server.label()));
    }
    if record.asked_needle {
        return Some(format!("{}: step {} carried the question, so its prompt is not the other's", server.label(), record.tokens));
    }
    None
}

/// The first token's top-10 of one run against the other's, and the greedy tokens that agree.
pub fn compare_records(a: &StepRecord, b: &StepRecord) -> Value {
    let probability_in = |record: &StepRecord, token: &str| {
        record.top10.iter().find(|t| t.token == token).map_or(0.0, |t| t.prob)
    };
    let tokens = a.top10.iter().chain(b.top10.iter()).map(|t| t.token.as_str());
    let max_difference = tokens
        .map(|token| (probability_in(a, token) - probability_in(b, token)).abs())
        .fold(0.0, f64::max);
    let compared = GREEDY_COMPARED.min(a.written.len()).min(b.written.len());
    let agreeing = (0..compared).filter(|&i| a.written[i] == b.written[i]).count();
    json!({
        "tokens": a.tokens,
        "top10_max_difference": max_difference,
        "top10_within_gate": max_difference <= TOP10_GATE,
        "gate": TOP10_GATE,
        "greedy_compared": compared,
        "greedy_agreeing": agreeing,
    })
}

/// The depth steps in a results file, as the comparisons and the lookahead summary read them.
pub fn observed_from_lines(lines: &[Value]) -> Vec<Observed> {
    lines
        .iter()
        .filter_map(|line| {
            let server = Server::from_depth_step(line["step"].as_str()?)?;
            let stats = line["kv_tier_stats"].is_object().then(|| line["kv_tier_stats"].clone());
            Some(Observed { server, record: record_from_json(line)?, stats })
        })
        .collect()
}

/// Whether a depth line's first token held numbers: its mark, or for a line written before the mark, a top-10.
pub fn is_finite_line(line: &Value) -> bool {
    line["finite"].as_bool().unwrap_or_else(|| line["top10"].as_array().is_some_and(|top10| !top10.is_empty()))
}

fn record_from_json(line: &Value) -> Option<StepRecord> {
    let top10: Vec<TopToken> = line["top10"]
        .as_array()?
        .iter()
        .filter_map(|t| Some(TopToken { id: t["id"].as_i64(), token: t["token"].as_str()?.to_string(), prob: t["prob"].as_f64()? }))
        .collect();
    Some(StepRecord {
        tokens: usize::try_from(line["tokens"].as_u64()?).ok()?,
        read_tps: line["read_tps"].as_f64()?,
        write_tps: line["write_tps"].as_f64()?,
        finite: is_finite_line(line),
        top10,
        written: line["written"].as_array()?.iter().filter_map(Value::as_i64).collect(),
        text: line["text"].as_str().unwrap_or_default().to_string(),
        asked_needle: !line["needle_found"].is_null(),
        unreadable_first_entry: None,
    })
}
