//! The rewrite of one messages body: the split into turns, the compaction of the turn that just ended, and the swap
//! of every finished turn's recorded calls for their short forms. The current turn, and everything that is not a
//! recorded tool_use input or tool_result content, passes as sent.

use std::collections::{HashMap, HashSet};
use std::sync::Mutex;

use serde_json::Value;

use crate::shortform::{self, ResultBody};
use crate::store::{lock, CallForms, ChatStore, NewCall, StoreError};

/// What the rewrite did. A body of None goes up exactly as it was received.
pub struct Rewrite {
    pub body: Option<Vec<u8>>,
    pub swapped: usize,
    pub compacted: usize,
}

impl Rewrite {
    pub fn unchanged() -> Self {
        Self { body: None, swapped: 0, compacted: 0 }
    }
}

/// Compacts the turn that just ended, under the chat's lock, then swaps every finished turn's recorded calls.
pub fn rewrite(body: &[u8], store: &Mutex<ChatStore>) -> Result<Rewrite, StoreError> {
    // A body serde_json cannot read (not JSON, or a lone surrogate escape) is no conversation to rewrite.
    let Ok(mut root) = serde_json::from_slice::<Value>(body) else { return Ok(Rewrite::unchanged()) };
    let Some(messages) = root.get_mut("messages").and_then(Value::as_array_mut) else { return Ok(Rewrite::unchanged()) };
    let starts = turn_starts(messages);
    let [.., just_ended, current] = starts.as_slice() else { return Ok(Rewrite::unchanged()) };
    let (just_ended, current) = (*just_ended, *current);

    let mut store = lock(store);
    if !store.is_open() {
        return Ok(Rewrite::unchanged());
    }
    let new_calls = unrecorded_calls(&messages[just_ended..current], &store);
    let compacted = store.record_calls(&new_calls, call_forms)?;
    let swapped = swap_finished(&mut messages[..current], &store);
    drop(store);
    if swapped == 0 {
        return Ok(Rewrite { body: None, swapped, compacted });
    }
    let body = serde_json::to_vec(&root).map_err(StoreError::Json)?;
    Ok(Rewrite { body: Some(body), swapped, compacted })
}

/// blake3 of the input's compact JSON as received (preserve_order and arbitrary_precision keep its order and numbers).
pub fn input_hash(input: &Value) -> String {
    blake3::hash(input.to_string().as_bytes()).to_hex().to_string()
}

/// The index where each turn starts: a user message whose content holds no tool_result block. Messages before the
/// first such message form a turn of their own.
fn turn_starts(messages: &[Value]) -> Vec<usize> {
    let mut starts: Vec<usize> = (0..messages.len()).filter(|index| opens_turn(&messages[*index])).collect();
    if !messages.is_empty() && starts.first() != Some(&0) {
        starts.insert(0, 0);
    }
    starts
}

fn opens_turn(message: &Value) -> bool {
    if role(message) != Some("user") {
        return false;
    }
    match message.get("content") {
        Some(Value::Array(blocks)) => !blocks.iter().any(|block| block_type(block) == Some("tool_result")),
        _ => true,
    }
}

/// The turn's calls the record does not hold and the rules say are worth recording, in the order they were made.
/// A tool_use with no tool_result in the turn has nothing to record yet.
fn unrecorded_calls(turn: &[Value], store: &ChatStore) -> Vec<NewCall> {
    let mut uses: Vec<(&str, &str, &Value)> = Vec::new();
    let mut results: HashMap<&str, (&Value, bool)> = HashMap::new();
    for message in turn {
        let is_assistant = role(message) == Some("assistant");
        for block in content_blocks(message) {
            match block_type(block) {
                Some("tool_use") if is_assistant => {
                    if let (Some(id), Some(tool)) = (str_field(block, "id"), str_field(block, "name")) {
                        uses.push((id, tool, block.get("input").unwrap_or(&Value::Null)));
                    }
                }
                Some("tool_result") if !is_assistant => {
                    if let Some(id) = str_field(block, "tool_use_id") {
                        let is_error = block.get("is_error").and_then(Value::as_bool).unwrap_or(false);
                        results.insert(id, (block.get("content").unwrap_or(&Value::Null), is_error));
                    }
                }
                _ => {}
            }
        }
    }
    uses.into_iter()
        .filter(|(id, _, _)| store.recorded(id).is_none())
        .filter_map(|(id, tool, input)| {
            let (content, is_error) = results.get(id)?;
            let worth_recording = shortform::is_worth_recording(input, &ResultBody::from_content(content));
            worth_recording.then(|| NewCall {
                tool_use_id: id.to_owned(),
                input_hash: input_hash(input),
                tool: tool.to_owned(),
                input: input.clone(),
                result_content: (*content).clone(),
                is_error: *is_error,
            })
        })
        .collect()
}

fn call_forms(key: &str, call: &NewCall) -> CallForms {
    let result = ResultBody::from_content(&call.result_content);
    CallForms {
        short_input: shortform::short_input(key, &call.tool, &call.input),
        short_result: shortform::short_result(key, &result, call.is_error),
        description: shortform::usable_description(&call.tool, &call.input),
        input_text: shortform::input_text(&call.input),
        result_text: result.text,
    }
}

/// Swaps, in the finished turns, each recorded call whose input hash still matches; answers how many calls changed.
/// A tool_use always comes before its tool_result, so one pass in order sees every match before its result.
fn swap_finished(messages: &mut [Value], store: &ChatStore) -> usize {
    let mut matched: HashSet<String> = HashSet::new();
    let mut swapped: HashSet<String> = HashSet::new();
    for message in messages.iter_mut() {
        let is_assistant = role(message) == Some("assistant");
        let Some(blocks) = message.get_mut("content").and_then(Value::as_array_mut) else { continue };
        for block in blocks {
            match block_type(block) {
                Some("tool_use") if is_assistant => swap_input(block, store, &mut matched, &mut swapped),
                Some("tool_result") if !is_assistant => swap_result(block, store, &matched, &mut swapped),
                _ => {}
            }
        }
    }
    swapped.len()
}

fn swap_input(block: &mut Value, store: &ChatStore, matched: &mut HashSet<String>, swapped: &mut HashSet<String>) {
    let Some(id) = str_field(block, "id").map(str::to_owned) else { return };
    let Some(recorded) = store.recorded(&id) else { return };
    if recorded.input_hash != input_hash(block.get("input").unwrap_or(&Value::Null)) {
        return;
    }
    if let Some(short_input) = &recorded.short_input {
        block["input"] = short_input.clone();
        swapped.insert(id.clone());
    }
    matched.insert(id);
}

/// The result's content becomes the short result; is_error and every other field stay.
fn swap_result(block: &mut Value, store: &ChatStore, matched: &HashSet<String>, swapped: &mut HashSet<String>) {
    let Some(id) = str_field(block, "tool_use_id").map(str::to_owned) else { return };
    if !matched.contains(&id) {
        return;
    }
    let Some(short_result) = store.recorded(&id).and_then(|recorded| recorded.short_result.clone()) else { return };
    block["content"] = Value::String(short_result);
    swapped.insert(id);
}

fn content_blocks(message: &Value) -> &[Value] {
    message.get("content").and_then(Value::as_array).map_or(&[], Vec::as_slice)
}

fn role(message: &Value) -> Option<&str> {
    str_field(message, "role")
}

fn block_type(block: &Value) -> Option<&str> {
    str_field(block, "type")
}

fn str_field<'a>(value: &'a Value, field: &str) -> Option<&'a str> {
    value.get(field).and_then(Value::as_str)
}
