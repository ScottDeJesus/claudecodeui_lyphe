//! One subagent transcript read row by row, in file order: its steps, the tool results attached to
//! them, and the facts its card is drawn from, written as the verb's record.

use std::collections::HashMap;

use serde_json::value::RawValue;
use serde_json::Value;

use super::fields::{decode_string, decoded, is_null, is_string, js_string, json_string, parts_of, MessageFields, Part, PartFields, Raw, RowFields, TextField};
use super::{Window, WindowEnd};
use crate::search::claude_row::is_claude_turn_lookalike;
use crate::search::matcher::is_js_whitespace;
use crate::search::row::js_truthy;

/// One step of the timeline; each JSON-valued field holds its raw JSON text.
enum Activity {
    Tool { id: String, name: String, input: Option<String>, timestamp: Option<String>, result: Option<String> },
    Said { kind: &'static str, content: String, timestamp: Option<String> },
}

impl Activity {
    fn to_json(&self) -> String {
        match self {
            Activity::Tool { id, name, input, timestamp, result } => {
                let mut json = format!("{{\"kind\":\"tool\",\"toolId\":{},\"toolName\":{}", json_string(id), json_string(name));
                push_field(&mut json, "toolInput", input.as_deref());
                push_field(&mut json, "timestamp", timestamp.as_deref());
                push_field(&mut json, "toolResult", result.as_deref());
                json.push('}');
                json
            }
            Activity::Said { kind, content, timestamp } => {
                let mut json = format!("{{\"kind\":\"{kind}\",\"content\":{content}");
                push_field(&mut json, "timestamp", timestamp.as_deref());
                json.push('}');
                json
            }
        }
    }
}

#[derive(Default)]
pub(super) struct Transcript {
    activity: Vec<Activity>,
    /// A tool with a non-empty id, by that id; a later tool of the same id takes its place.
    tool_by_id: HashMap<String, usize>,
    models: Vec<String>,
    /// (the message id, the usage's raw JSON), in file order.
    usages: Vec<(String, String)>,
    /// Absent until an assistant row was read; then that row's raw stop reason, or none.
    stop_reason: Option<Option<String>>,
    last_record_at: Option<String>,
    interrupted: bool,
    failed: bool,
}

impl Transcript {
    pub(super) fn read_row(&mut self, row: &RowFields<'_>) {
        let kind = decoded(row.kind);
        let message = row
            .message
            .filter(|raw| raw.get().starts_with('{'))
            .and_then(|raw| serde_json::from_str::<MessageFields<'_>>(raw.get()).ok());
        let role = message.as_ref().and_then(|message| decoded(message.role));
        if is_claude_turn_lookalike(role.as_deref(), kind.as_deref()) {
            return;
        }
        let timestamp = row.timestamp.filter(|raw| is_string(raw));
        // An empty timestamp never stands: the Node reader tested it for truth.
        if let Some(stamp) = timestamp.filter(|raw| raw.get() != "\"\"") {
            self.last_record_at = Some(stamp.get().to_owned());
        }
        let parts = message.as_ref().and_then(|message| parts_of(message.content));
        match kind.as_deref() {
            Some("assistant") => {
                self.failed = row.is_api_error_message.is_some_and(|raw| raw.get() == "true");
                self.interrupted = false;
            }
            Some("user") => {
                self.failed = false;
                self.interrupted = parts.as_deref().is_some_and(|parts| parts.iter().any(Part::is_interruption_marker));
            }
            _ => {}
        }
        let (Some(message), Some(parts)) = (message.as_ref(), parts.as_deref()) else { return };
        let timestamp = timestamp.map(RawValue::get);
        match role.as_deref() {
            Some("assistant") => self.read_reply(row, message, parts, timestamp),
            Some("user") => self.attach_tool_results(parts),
            _ => {}
        }
    }

    fn read_reply(&mut self, row: &RowFields<'_>, message: &MessageFields<'_>, parts: &[Part<'_>], timestamp: Option<&str>) {
        if let Some(model) = decoded(message.model) {
            if self.models.last() != Some(&model) {
                self.models.push(model);
            }
        }
        self.stop_reason = Some(message.stop_reason.filter(|raw| is_string(raw)).map(|raw| raw.get().to_owned()));
        if let Some(usage) = message.usage.filter(|raw| raw.get().starts_with('{')) {
            // `message.id ?? uuid ?? ''`: a null id falls through as a missing one does.
            let id = message.id.filter(|raw| !is_null(raw)).or(row.uuid.filter(|raw| !is_null(raw)));
            self.usages.push((js_string(id, ""), usage.get().to_owned()));
        }
        for part in parts {
            match part {
                Part::Object(fields) => self.read_reply_part(fields, timestamp),
                Part::Null => return,
                Part::Other => {}
            }
        }
    }

    fn read_reply_part(&mut self, part: &PartFields<'_>, timestamp: Option<&str>) {
        match decoded(part.kind).as_deref() {
            Some("tool_use") => {
                let id = js_string(part.id, "");
                if !id.is_empty() {
                    self.tool_by_id.insert(id.clone(), self.activity.len());
                }
                self.activity.push(Activity::Tool {
                    id,
                    name: js_string(part.name, "Tool"),
                    input: part.input.map(|raw| raw.get().to_owned()),
                    timestamp: timestamp.map(str::to_owned),
                    result: None,
                });
            }
            Some("text") => self.push_said("text", part.text, timestamp),
            Some("thinking") => self.push_said("thinking", part.thinking, timestamp),
            _ => {}
        }
    }

    fn push_said(&mut self, kind: &'static str, content: Raw<'_>, timestamp: Option<&str>) {
        let Some(content) = content.filter(|raw| is_string(raw)) else { return };
        let text = decode_string(content.get());
        if text.chars().all(is_js_whitespace) {
            return;
        }
        self.activity.push(Activity::Said { kind, content: content.get().to_owned(), timestamp: timestamp.map(str::to_owned) });
    }

    fn attach_tool_results(&mut self, parts: &[Part<'_>]) {
        for part in parts {
            let fields = match part {
                Part::Object(fields) => fields,
                Part::Null => return,
                Part::Other => continue,
            };
            if decoded(fields.kind).as_deref() != Some("tool_result") {
                continue;
            }
            let Some(&index) = self.tool_by_id.get(&js_string(fields.tool_use_id, "")) else { continue };
            if let Activity::Tool { result, .. } = &mut self.activity[index] {
                *result = Some(tool_result_of(fields));
            }
        }
    }

    pub(super) fn into_record(self, index: usize, window: Window, mtime_ms: Option<f64>) -> String {
        let total = self.activity.len();
        let count = window.count.min(total);
        let shown = match window.from {
            WindowEnd::Start => &self.activity[..count],
            WindowEnd::End => &self.activity[total - count..],
        };
        let activity: Vec<String> = shown.iter().map(Activity::to_json).collect();
        let models: Vec<String> = self.models.iter().map(|model| json_string(model)).collect();
        let usages: Vec<String> =
            self.usages.iter().map(|(id, usage)| format!("{{\"id\":{},\"usage\":{usage}}}", json_string(id))).collect();
        let mut record = format!(
            "{{\"i\":{index},\"activity\":[{}],\"total\":{total},\"models\":[{}],\"usages\":[{}]",
            activity.join(","),
            models.join(","),
            usages.join(",")
        );
        if let Some(stop_reason) = &self.stop_reason {
            push_field(&mut record, "stopReason", Some(stop_reason.as_deref().unwrap_or("null")));
        }
        push_field(&mut record, "lastRecordAt", self.last_record_at.as_deref());
        record.push_str(&format!(",\"interrupted\":{},\"failed\":{}", self.interrupted, self.failed));
        let mtime = mtime_ms.and_then(serde_json::Number::from_f64).map(|ms| ms.to_string());
        push_field(&mut record, "mtimeMs", mtime.as_deref());
        record.push('}');
        record
    }
}

/// A tool result as the card shows it: `content` (absent when the part has none) and `isError` by
/// JavaScript's truth.
fn tool_result_of(part: &PartFields<'_>) -> String {
    let is_error = part.is_error.and_then(|raw| serde_json::from_str::<Value>(raw.get()).ok()).is_some_and(|value| js_truthy(&value));
    match part.content {
        Some(content) => format!("{{\"content\":{},\"isError\":{is_error}}}", result_content(content)),
        None => format!("{{\"isError\":{is_error}}}"),
    }
}

/// A string as itself; an array as each element's text joined by a newline; anything else as its JSON,
/// which the line holds as written.
fn result_content(content: &RawValue) -> String {
    let text = content.get();
    if text.starts_with('"') {
        return text.to_owned();
    }
    if text.starts_with('[') {
        let elements: Vec<&RawValue> = serde_json::from_str(text).unwrap_or_default();
        let texts: Vec<String> = elements.into_iter().map(element_text).collect();
        return json_string(&texts.join("\n"));
    }
    json_string(text)
}

/// `element?.text || ''` for one element of a tool result's content array.
fn element_text(element: &RawValue) -> String {
    if !element.get().starts_with('{') {
        return String::new();
    }
    let Some(text) = serde_json::from_str::<TextField<'_>>(element.get()).ok().and_then(|field| field.text) else {
        return String::new();
    };
    let is_truthy = serde_json::from_str::<Value>(text.get()).is_ok_and(|value| js_truthy(&value));
    if is_truthy { js_string(Some(text), "") } else { String::new() }
}

fn push_field(json: &mut String, key: &str, value: Option<&str>) {
    if let Some(value) = value {
        json.push_str(",\"");
        json.push_str(key);
        json.push_str("\":");
        json.push_str(value);
    }
}
