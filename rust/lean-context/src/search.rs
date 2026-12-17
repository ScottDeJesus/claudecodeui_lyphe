//! The `search` tool: the keys whose text holds a query, one line each.

use serde_json::Value;

use crate::recall::Hit;
use crate::short::{arg_of, clip, first_non_empty_line, thousands};
use crate::store::{Store, StoreError};
use crate::tool::{optional_count, required_text, Args, ToolResult};

const DEFAULT_LIMIT: usize = 10;
const MAX_LIMIT: usize = 25;
const NO_HITS: &str = "no keys match";
const SUMMARY_MAX_CHARS: usize = 80;

pub fn run(store: Option<&Store>, args: &Args) -> Result<ToolResult, StoreError> {
    let query = match required_text(args, "query") {
        Ok(query) => query,
        Err(problem) => return Ok(ToolResult::error(problem)),
    };
    let limit = match optional_count(args, "limit") {
        Ok(limit) => limit.unwrap_or(DEFAULT_LIMIT).min(MAX_LIMIT),
        Err(problem) => return Ok(ToolResult::error(problem)),
    };
    let hits = match store {
        Some(store) => store.search(query, limit)?,
        None => Vec::new(),
    };
    if hits.is_empty() {
        return Ok(ToolResult::text(NO_HITS));
    }
    let lines: Vec<String> = hits.iter().map(line_of).collect();
    Ok(ToolResult::text(lines.join("\n")))
}

fn line_of(hit: &Hit) -> String {
    let size = format!("{} lines · {} chars", thousands(hit.result_text.lines().count()), thousands(hit.result_text.chars().count()));
    let Some(input) = &hit.input_json else {
        let summary = clip(first_non_empty_line(&hit.description), SUMMARY_MAX_CHARS);
        return format!("{} · agent report · {summary} · {size}", hit.key);
    };
    let arg = serde_json::from_str::<Value>(input)
        .ok()
        .as_ref()
        .and_then(arg_of)
        .map(|(field, value)| format!(" · {field}={value}"))
        .unwrap_or_default();
    let state = if hit.is_error { "error" } else { "ok" };
    format!("{} · {}{arg} · {state} · {size}", hit.key, hit.tool)
}