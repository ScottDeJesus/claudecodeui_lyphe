//! Step 2: in the most recent finished turn, each heavy call and each long notice is kept in the store once.

use std::collections::HashMap;
use std::ops::Range;

use serde_json::Value;

use crate::config::{HEAVY_RESULT_CHARS, LEAN_TOOL_PREFIX};
use crate::fail::Fail;
use crate::hash;
use crate::heavy::{self, LongString, ResultView};
use crate::notice;
use crate::rewrite::Counts;
use crate::scan::{result_index, Block, Content, Scan, Span};
use crate::short::{self, json_string, ResultFacts};
use crate::splice::{self, Splice};
use crate::store::{CallRow, NoticeRow, Store};

pub fn compact_turn(scan: &Scan<'_>, turn: Range<usize>, store: &Store, counts: &mut Counts) -> Result<(), Fail> {
    let messages = scan.messages.get(turn).unwrap_or(&[]);
    let results = result_index(messages);
    for message in messages {
        let is_user = message.role == "user";
        match &message.content {
            Content::Blocks(blocks) => {
                for block in blocks {
                    if block.kind == "tool_use" {
                        compact_call(scan.text, block, &results, store, counts)?;
                    } else if is_user && block.kind == "text" {
                        if let Some(span) = block.text {
                            compact_notice(scan.text, span, store, counts)?;
                        }
                    }
                }
            }
            Content::Text(span) if is_user => compact_notice(scan.text, *span, store, counts)?,
            Content::Text(_) | Content::Other => {}
        }
    }
    Ok(())
}

/// Everything a call's row is made from.
struct CallParts<'a> {
    tool: &'a str,
    input: &'a str,
    input_value: Option<Value>,
    longs: Vec<LongString>,
    content: Option<&'a str>,
    view: ResultView,
    is_error: bool,
}

fn compact_call(
    text: &str,
    block: &Block<'_>,
    results: &HashMap<&str, &Block<'_>>,
    store: &Store,
    counts: &mut Counts,
) -> Result<(), Fail> {
    let (Some(id), Some(tool), Some(input_span)) = (block.id.as_deref(), block.name.as_deref(), block.input) else {
        return Ok(());
    };
    let Some(result) = results.get(id) else { return Ok(()) };
    if tool.starts_with(LEAN_TOOL_PREFIX) || store.has_call(id)? {
        return Ok(());
    }
    let input = input_span.slice(text);
    let content = result.content.map(|span| span.slice(text));
    let parts = CallParts {
        tool,
        input,
        input_value: serde_json::from_str(input).ok(),
        longs: heavy::long_strings(input),
        content,
        view: heavy::result_view(content),
        is_error: result.is_error,
    };
    if parts.longs.is_empty() && !parts.view.is_heavy() {
        return Ok(());
    }
    if store.insert_call(id, |key| call_row(key, &parts))?.is_some() {
        counts.compacted += 1;
    }
    Ok(())
}

fn call_row(key: &str, parts: &CallParts<'_>) -> CallRow {
    let (short_input_json, input_freed) = short_input(key, parts);
    let (short_result, result_freed) = short_result(key, parts);
    let mut input_text = String::new();
    if let Some(value) = &parts.input_value {
        collect_strings(value, &mut input_text);
    }
    CallRow {
        tool: parts.tool.to_owned(),
        input_hash: hash::hex(parts.input.as_bytes()),
        input_json: parts.input.to_owned(),
        result_json: parts.content.map(str::to_owned),
        is_error: parts.is_error,
        short_input_json,
        short_result,
        freed_chars: input_freed + result_freed,
        description: parts.input_value.as_ref().and_then(|value| value.get("description")?.as_str()).unwrap_or("").to_owned(),
        input_text,
        result_text: parts.view.text.clone().unwrap_or_default(),
    }
}

/// The input with each long string replaced in place, and the characters that took out.
fn short_input(key: &str, parts: &CallParts<'_>) -> (Option<String>, usize) {
    if parts.longs.is_empty() {
        return (None, 0);
    }
    let splices = parts
        .longs
        .iter()
        .map(|long| Splice {
            range: long.range.clone(),
            with: json_string(&short::input_form(key, parts.tool, &long.field, long.chars, &long.value)),
        })
        .collect();
    match splice::apply_str(parts.input, splices) {
        Ok(short) => {
            let freed = parts.input.chars().count().saturating_sub(short.chars().count());
            (Some(short), freed)
        }
        Err(_) => (None, 0),
    }
}

/// The short text a heavy result's content becomes (its JSON string is written at swap time), and the characters that took out.
fn short_result(key: &str, parts: &CallParts<'_>) -> (Option<String>, usize) {
    if !parts.view.is_heavy() {
        return (None, 0);
    }
    let facts = ResultFacts {
        key,
        tool: parts.tool,
        arg: parts.input_value.as_ref().and_then(short::arg_of),
        is_error: parts.is_error,
        text: parts.view.text.as_deref(),
        images: parts.view.images,
    };
    let form = short::result_form(&facts);
    let freed = parts.view.text_chars().saturating_sub(form.chars().count());
    (Some(form), freed)
}

fn collect_strings(value: &Value, into: &mut String) {
    match value {
        Value::String(text) => {
            into.push_str(text);
            into.push('\n');
        }
        Value::Array(items) => items.iter().for_each(|item| collect_strings(item, into)),
        Value::Object(fields) => fields.values().for_each(|field| collect_strings(field, into)),
        Value::Null | Value::Bool(_) | Value::Number(_) => {}
    }
}

fn compact_notice(text: &str, span: Span, store: &Store, counts: &mut Counts) -> Result<(), Fail> {
    let literal = span.slice(text);
    let Ok(decoded) = serde_json::from_str::<String>(literal) else { return Ok(()) };
    let Some(found) = notice::parse(&decoded) else { return Ok(()) };
    let report_chars = found.report.chars().count();
    if report_chars <= HEAVY_RESULT_CHARS || notice::raw_report_range(literal).is_none() {
        return Ok(());
    }
    let text_hash = hash::hex(decoded.as_bytes());
    if store.has_notice(&text_hash)? {
        return Ok(());
    }
    let row = |key: &str| {
        let short_report = notice::short_form(key, &found.report);
        NoticeRow {
            summary: found.summary.clone(),
            report: found.report.clone(),
            freed_chars: report_chars.saturating_sub(short_report.chars().count()),
            short_report,
        }
    };
    if store.insert_notice(&text_hash, row)?.is_some() {
        counts.compacted += 1;
    }
    Ok(())
}