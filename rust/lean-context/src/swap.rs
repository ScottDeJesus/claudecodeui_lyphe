//! Step 3: in every finished turn, stored short forms are written over the heavy sides of their calls,
//! fetch results become pointers, notices lose their reports and, on request, thinking blocks are removed.

use std::collections::HashMap;
use std::ops::Range;

use serde_json::Value;

use crate::config::FETCH_TOOL;
use crate::fail::Fail;
use crate::hash;
use crate::heavy;
use crate::notice;
use crate::rewrite::{Counts, Options};
use crate::scan::{result_index, Block, Content, Message, Scan, Span};
use crate::short::{self, json_string, json_string_body};
use crate::splice::Splice;
use crate::store::Store;

pub fn swap_turn(
    scan: &Scan<'_>,
    turn: Range<usize>,
    store: &Store,
    options: Options,
    splices: &mut Vec<Splice>,
    counts: &mut Counts,
) -> Result<(), Fail> {
    let messages = scan.messages.get(turn).unwrap_or(&[]);
    let results = result_index(messages);
    for message in messages {
        let is_user = message.role == "user";
        match &message.content {
            Content::Blocks(blocks) => {
                for block in blocks {
                    if block.kind == "tool_use" {
                        swap_call(scan.text, block, &results, store, splices, counts)?;
                    } else if is_user && block.kind == "text" {
                        if let Some(span) = block.text {
                            swap_notice(scan.text, span, store, splices, counts)?;
                        }
                    }
                }
            }
            Content::Text(span) if is_user => swap_notice(scan.text, *span, store, splices, counts)?,
            Content::Text(_) | Content::Other => {}
        }
        if options.drop_thinking {
            drop_thinking(message, store, splices, counts)?;
        }
    }
    Ok(())
}

fn swap_call(
    text: &str,
    block: &Block<'_>,
    results: &HashMap<&str, &Block<'_>>,
    store: &Store,
    splices: &mut Vec<Splice>,
    counts: &mut Counts,
) -> Result<(), Fail> {
    let (Some(id), Some(tool), Some(input_span)) = (block.id.as_deref(), block.name.as_deref(), block.input) else {
        return Ok(());
    };
    let result = results.get(id).copied();
    let input = input_span.slice(text);
    if tool == FETCH_TOOL {
        point_at_store(text, input, result, splices, counts);
        return Ok(());
    }
    let Some(form) = store.call_form(id)? else { return Ok(()) };
    if form.input_hash != hash::hex(input.as_bytes()) {
        return Ok(());
    }
    let mut swapped = false;
    if let Some(short_input) = form.short_input_json {
        splices.push(Splice { range: input_span.range(), with: short_input });
        swapped = true;
    }
    if let (Some(short_result), Some(content)) = (form.short_result, result.and_then(|result| result.content)) {
        splices.push(Splice { range: content.range(), with: json_string(&short_result) });
        swapped = true;
    }
    if swapped {
        counts.swapped += 1;
    }
    Ok(())
}

/// A finished turn's fetch result is replaced by the pointer, by rule: no key is taken and no row made.
/// An error result, a result that is not a fetch answer and the call's own input pass as sent.
fn point_at_store(text: &str, input: &str, result: Option<&Block<'_>>, splices: &mut Vec<Splice>, counts: &mut Counts) {
    let Some(result) = result.filter(|result| !result.is_error) else { return };
    let Some(content) = result.content else { return };
    let Some(answer) = heavy::result_view(Some(content.slice(text))).text else { return };
    let Some(header) = short::fetch_header(&answer) else { return };
    let key = serde_json::from_str::<Value>(input)
        .ok()
        .and_then(|value| value.get("key")?.as_str().map(str::to_owned))
        .unwrap_or(header.key);
    let pointer = short::pointer_form(&key, &header.first, &header.last, &header.total);
    splices.push(Splice { range: content.range(), with: json_string(&pointer) });
    counts.pointers += 1;
}

fn swap_notice(text: &str, span: Span, store: &Store, splices: &mut Vec<Splice>, counts: &mut Counts) -> Result<(), Fail> {
    let literal = span.slice(text);
    let Ok(decoded) = serde_json::from_str::<String>(literal) else { return Ok(()) };
    if notice::parse(&decoded).is_none() {
        return Ok(());
    }
    let Some(short_report) = store.short_report(&hash::hex(decoded.as_bytes()))? else { return Ok(()) };
    let Some(report) = notice::raw_report_range(literal) else { return Ok(()) };
    splices.push(Splice {
        range: span.start + report.start..span.start + report.end,
        with: json_string_body(&short_report),
    });
    counts.notices += 1;
    Ok(())
}

fn is_thinking(block: &Block<'_>) -> bool {
    block.kind == "thinking" || block.kind == "redacted_thinking"
}

/// Removes an assistant message's thinking blocks whole, with the comma that separates each from its neighbour.
/// A message that would be left with no content keeps them all; a block is never edited.
fn drop_thinking(message: &Message<'_>, store: &Store, splices: &mut Vec<Splice>, counts: &mut Counts) -> Result<(), Fail> {
    let Content::Blocks(blocks) = &message.content else { return Ok(()) };
    if message.role != "assistant" {
        return Ok(());
    }
    let Some(last_kept) = blocks.iter().rposition(|block| !is_thinking(block)) else { return Ok(()) };
    for (index, block) in blocks.iter().enumerate().filter(|(_, block)| is_thinking(block)) {
        if index < last_kept {
            splices.push(Splice { range: block.span.start..blocks[index + 1].span.start, with: String::new() });
        } else if index == last_kept + 1 {
            // The trailing run goes as one span, from the end of the last kept block to the end of the last block.
            let end = blocks.last().map_or(block.span.end, |last| last.span.end);
            splices.push(Splice { range: blocks[last_kept].span.end..end, with: String::new() });
        }
        counts.think_dropped += 1;
        if let Some(signature) = block.signature.as_deref() {
            counts.think_freed += store.thinking_tokens(&hash::hex(signature.as_bytes()))?.unwrap_or(0);
        }
    }
    Ok(())
}