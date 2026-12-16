//! `kvt-window depth`: tokenize one text, then send its first N tokens to /completion for each step.

use std::fs;
use std::path::Path;

use serde_json::{json, Value};

use crate::server::Http;
use crate::{parse_flags, required, Result};

const DEFAULT_WRITE_TOKENS: u32 = 64;
const TOP_PROBS: u32 = 10;
/// Near the start, so the question at the last step has to reach back across the whole prompt.
const NEEDLE_POSITION_TOKENS: usize = 128;
const NEEDLE_SENTENCE: &str = "\nThe vault of the Hephaestus window opens with the passphrase 7-QUARTZ-LANTERN-4417.\n";
pub const NEEDLE_CODE: &str = "7-QUARTZ-LANTERN-4417";
const NEEDLE_QUESTION: &str =
    "\n\nQuestion: What is the passphrase that opens the vault of the Hephaestus window?\nAnswer: The passphrase is";

const UNREADABLE_ENTRY_CHARS: usize = 1200;

/// How a run treats the planted sentence. Steps 5 and 6 plant it without asking, so their prompts are the
/// same tokens as step 7's and the servers can be compared.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Needle {
    Absent,
    Planted,
    Asked,
}

#[derive(Clone)]
pub struct TopToken {
    pub id: Option<i64>,
    pub token: String,
    pub prob: f64,
}

#[derive(Clone)]
pub struct StepRecord {
    pub tokens: usize,
    pub read_tps: f64,
    pub write_tps: f64,
    /// Whether the first written token's probabilities are numbers: llama-server prints one that is not as null.
    pub finite: bool,
    pub top10: Vec<TopToken>,
    pub written: Vec<i64>,
    pub text: String,
    pub asked_needle: bool,
    /// The reply's first completion_probabilities entry, kept only when no top-10 could be read from it.
    pub unreadable_first_entry: Option<String>,
}

impl StepRecord {
    pub fn to_json(&self) -> Value {
        let top10: Vec<Value> =
            self.top10.iter().map(|t| json!({"id": t.id, "token": t.token, "prob": t.prob})).collect();
        let mut line = json!({
            "tokens": self.tokens,
            "read_tps": self.read_tps,
            "write_tps": self.write_tps,
            "finite": self.finite,
            "top10": top10,
            "written": self.written,
            "text": self.text,
        });
        if let Some(raw) = &self.unreadable_first_entry {
            line["unreadable_first_entry"] = json!(raw);
        }
        if self.asked_needle {
            line["needle_found"] = json!(self.text.contains(NEEDLE_CODE));
        }
        line
    }
}

/// The text as tokens, the planted sentence already in it, and the question that asks for it.
pub struct Prompts {
    tokens: Vec<i64>,
    question: Vec<i64>,
}

pub fn run_cli(args: &[String]) -> Result<()> {
    let flags = parse_flags(args, &["--base", "--text", "--steps", "--write"], &["--needle"])?;
    let base = required(&flags, "--base")?.trim_end_matches('/');
    let steps = parse_steps(required(&flags, "--steps")?)?;
    let write = match flags.get("--write") {
        Some(count) => count.parse::<u32>().map_err(|e| format!("--write {count}: {e}"))?,
        None => DEFAULT_WRITE_TOKENS,
    };
    let text = read_text(Path::new(required(&flags, "--text")?))?;
    let http = Http::patient();
    let needle = if flags.contains_key("--needle") { Needle::Asked } else { Needle::Absent };
    let prompts = prepare(&http, base, &text, needle)?;
    measure(&http, base, &prompts, &steps, write, needle, &mut |record| {
        println!("{}", record.to_json());
        Ok(())
    })
}

fn read_text(path: &Path) -> Result<String> {
    let bytes = fs::read(path).map_err(|e| format!("reading {}: {e}", path.display()))?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

fn parse_steps(list: &str) -> Result<Vec<usize>> {
    let steps: std::result::Result<Vec<usize>, _> = list.split(',').map(|s| s.trim().parse::<usize>()).collect();
    let steps = steps.map_err(|e| format!("--steps {list}: {e}"))?;
    if steps.is_empty() || steps.contains(&0) {
        return Err(format!("--steps {list}: every step is a token count above zero").into());
    }
    Ok(steps)
}

/// Tokenizes the text once; unless the needle is absent, plants the sentence and tokenizes the question.
pub fn prepare(http: &Http, base: &str, text: &str, needle: Needle) -> Result<Prompts> {
    let mut tokens = tokenize(http, base, text, true)?;
    let mut question = Vec::new();
    if needle != Needle::Absent {
        let planted = tokenize(http, base, NEEDLE_SENTENCE, false)?;
        question = tokenize(http, base, NEEDLE_QUESTION, false)?;
        let at = NEEDLE_POSITION_TOKENS.min(tokens.len());
        tokens.splice(at..at, planted);
    }
    Ok(Prompts { tokens, question })
}

fn tokenize(http: &Http, base: &str, text: &str, add_special: bool) -> Result<Vec<i64>> {
    let reply = http.post_json(&format!("{base}/tokenize"), &json!({"content": text, "add_special": add_special}))?;
    let tokens = reply["tokens"].as_array().ok_or("/tokenize reply has no tokens array")?;
    tokens.iter().map(|t| t.as_i64().ok_or_else(|| "/tokenize token is not an integer".into())).collect()
}

/// One request per step; `on_step` sees each record as it lands. With `Needle::Asked` the last step carries the question.
/// The first step that is not finite is the last one made: a broken value stays in the context, so deeper steps measure nothing.
pub fn measure(
    http: &Http,
    base: &str,
    prompts: &Prompts,
    steps: &[usize],
    write: u32,
    needle: Needle,
    on_step: &mut dyn FnMut(&StepRecord) -> Result<()>,
) -> Result<()> {
    let deepest = steps.iter().copied().max().unwrap_or(0);
    if prompts.tokens.len() < deepest {
        return Err(format!("the text has {} tokens, the deepest step needs {deepest}", prompts.tokens.len()).into());
    }
    for (index, &step) in steps.iter().enumerate() {
        let asks_needle = needle == Needle::Asked && index + 1 == steps.len();
        let prompt = prompts.prompt_for(step, asks_needle)?;
        let body = json!({
            "prompt": prompt, "n_predict": write, "temperature": 0, "n_probs": TOP_PROBS,
            "cache_prompt": true, "return_tokens": true, "stream": false,
        });
        let reply = http.post_json(&format!("{base}/completion"), &body)?;
        let record = parse_reply(step, asks_needle, &reply)?;
        on_step(&record)?;
        if !record.finite {
            break;
        }
    }
    Ok(())
}

impl Prompts {
    fn prompt_for(&self, tokens: usize, asks_needle: bool) -> Result<Vec<i64>> {
        if !asks_needle {
            return Ok(self.tokens[..tokens].to_vec());
        }
        if self.question.is_empty() {
            return Err("the question was asked for but the needle was not planted".into());
        }
        let keep = tokens
            .checked_sub(self.question.len())
            .ok_or_else(|| format!("step {tokens} is shorter than the question ({} tokens)", self.question.len()))?;
        let mut prompt = self.tokens[..keep].to_vec();
        prompt.extend_from_slice(&self.question);
        Ok(prompt)
    }
}

fn parse_reply(tokens: usize, asked_needle: bool, reply: &Value) -> Result<StepRecord> {
    let timings = &reply["timings"];
    let read_tps = timings["prompt_per_second"].as_f64().ok_or("the reply has no timings.prompt_per_second")?;
    let write_tps = timings["predicted_per_second"].as_f64().ok_or("the reply has no timings.predicted_per_second")?;
    let first = &reply["completion_probabilities"][0];
    let first_token = first_token_top10(first);
    let finite = first_token.is_finite();
    let top10 = first_token.top10;
    let unreadable_first_entry = top10.is_empty().then(|| first.to_string().chars().take(UNREADABLE_ENTRY_CHARS).collect());
    Ok(StepRecord {
        tokens,
        read_tps,
        write_tps,
        finite,
        top10,
        written: written_tokens(reply),
        text: reply["content"].as_str().unwrap_or_default().to_string(),
        asked_needle,
        unreadable_first_entry,
    })
}

/// The first written token's top-10, and whether every entry the server listed held a number.
pub struct FirstToken {
    pub top10: Vec<TopToken>,
    every_entry_read: bool,
}

impl FirstToken {
    /// An empty top-10 and a null probability both mean the value is not a number.
    pub fn is_finite(&self) -> bool {
        !self.top10.is_empty() && self.every_entry_read && self.top10.iter().all(|t| t.prob.is_finite())
    }
}

/// llama-server names the list `top_logprobs` (log probabilities) in recent builds, `top_probs` or `probs` in older ones.
pub fn first_token_top10(first: &Value) -> FirstToken {
    let (entries, token_key, prob_of): (&Value, &str, fn(&Value) -> Option<f64>) = if first["top_logprobs"].is_array() {
        (&first["top_logprobs"], "token", |e| e["logprob"].as_f64().map(f64::exp))
    } else if first["top_probs"].is_array() {
        (&first["top_probs"], "token", |e| e["prob"].as_f64())
    } else {
        (&first["probs"], "tok_str", |e| e["prob"].as_f64())
    };
    let Some(entries) = entries.as_array() else { return FirstToken { top10: Vec::new(), every_entry_read: false } };
    let top10: Vec<TopToken> = entries
        .iter()
        .filter_map(|e| {
            Some(TopToken { id: e["id"].as_i64(), token: e[token_key].as_str()?.to_string(), prob: prob_of(e)? })
        })
        .collect();
    FirstToken { every_entry_read: top10.len() == entries.len(), top10 }
}

fn written_tokens(reply: &Value) -> Vec<i64> {
    if let Some(tokens) = reply["tokens"].as_array() {
        return tokens.iter().filter_map(Value::as_i64).collect();
    }
    let probabilities = reply["completion_probabilities"].as_array();
    probabilities.into_iter().flatten().filter_map(|entry| entry["id"].as_i64()).collect()
}
