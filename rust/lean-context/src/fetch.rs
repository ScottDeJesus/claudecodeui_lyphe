//! The `fetch` tool: the original behind a key, as three header lines and the lines asked for.

use serde_json::{json, Value};

use crate::config::FETCH_MAX_CHARS;
use crate::heavy::{self, LongString};
use crate::recall::{CallEntry, Entry, ReportEntry};
use crate::short::{clip, thousands};
use crate::splice::{self, Splice};
use crate::store::{Store, StoreError};
use crate::tool::{optional_count, required_text, Args, ToolResult};

const INPUT_SHOWN_MAX_CHARS: usize = 2_000;
const KEY_ECHO_MAX_CHARS: usize = 64;
const LONG_VALUE_PLACEHOLDER: &str = "\"<the value below>\"";
const RESULT_MARKER: &str = "--- result ---";
/// A line longer than this is read in pieces, each its own numbered line, so no part of it is out of from_line's reach
/// and a piece always fits under FETCH_MAX_CHARS with the header lines and the tail.
const LONG_LINE_PIECE_CHARS: usize = 30_000;

pub fn run(store: Option<&Store>, args: &Args) -> Result<ToolResult, StoreError> {
    let key = match required_text(args, "key") {
        Ok(key) => key,
        Err(problem) => return Ok(ToolResult::error(problem)),
    };
    let (from_line, max_lines) = match (optional_count(args, "from_line"), optional_count(args, "max_lines")) {
        (Ok(from_line), Ok(max_lines)) => (from_line, max_lines),
        (Err(problem), _) | (_, Err(problem)) => return Ok(ToolResult::error(problem)),
    };
    let entry = match store {
        Some(store) => store.entry(key)?,
        None => None,
    };
    let Some(entry) = entry else {
        return Ok(ToolResult::error(format!("no such key: {}", clip(key, KEY_ECHO_MAX_CHARS))));
    };
    let document = match entry {
        Entry::Call(call) => Document::of_call(key, &call),
        Entry::Report(report) => Document::of_report(key, &report),
    };
    Ok(document.answer(from_line, max_lines))
}

/// Everything a key keeps, laid out the way an answer reads it.
struct Document {
    key: String,
    title: String,
    subject: String,
    label: &'static str,
    body: Vec<String>,
    image_count: usize,
    images: Vec<Value>,
}

/// The lines of the body an answer carries, B being the last whole line returned.
struct Shown {
    lines: Vec<String>,
    last: usize,
    is_cut: bool,
}

impl Document {
    fn of_call(key: &str, call: &CallEntry) -> Document {
        let longs = heavy::long_strings(&call.input_json);
        let view = heavy::result_view(call.result_json.as_deref());
        let (kind, label) = if longs.is_empty() { ("tool result", "result") } else { ("tool call", "call") };
        let mut body = Vec::new();
        if !longs.is_empty() {
            for long in &longs {
                body.push(format!("--- value of \"{}\" ---", one_line(&long.field)));
                push_lines(&mut body, &long.value);
            }
            body.push(RESULT_MARKER.to_owned());
        }
        if let Some(text) = &view.text {
            push_lines(&mut body, text);
        }
        Document {
            key: key.to_owned(),
            title: format!("key {key} · {kind} · tool {}", one_line(&call.tool)),
            subject: format!("call input: {}", shown_input(&call.input_json, &longs)),
            label,
            body,
            image_count: view.images,
            images: image_blocks(call.result_json.as_deref()),
        }
    }

    fn of_report(key: &str, report: &ReportEntry) -> Document {
        Document {
            key: key.to_owned(),
            title: format!("key {key} · agent report"),
            subject: format!("task: {}", clip(&one_line(&report.summary), INPUT_SHOWN_MAX_CHARS)),
            label: "report",
            body: lines_of(&report.report),
            image_count: 0,
            images: Vec::new(),
        }
    }

    fn answer(&self, from_line: Option<usize>, max_lines: Option<usize>) -> ToolResult {
        let total = self.body.len();
        let start = from_line.map_or(0, |line| line - 1).min(total);
        let end = max_lines.map_or(total, |count| start.saturating_add(count)).min(total);
        let note = self.images_note(from_line.is_some());
        let shown = self.fit(start, end, &note);
        let (first, last) = if shown.lines.is_empty() { (0, 0) } else { (start + 1, shown.last) };
        let mut text = self.head(first, last, &note);
        for line in &shown.lines {
            text.push('\n');
            text.push_str(line);
        }
        if shown.is_cut {
            text.push('\n');
            text.push_str(&self.tail(shown.last + 1));
        }
        let answer = ToolResult::text(text);
        if from_line.is_none() { answer.with_images(self.images.clone()) } else { answer }
    }

    /// The whole lines of start..end that fit under FETCH_MAX_CHARS. The first line is always returned, so a reader
    /// asking for the rest always moves forward.
    fn fit(&self, start: usize, end: usize, note: &str) -> Shown {
        let selected = &self.body[start..end];
        let head_chars = self.head(start + 1, end, note).chars().count() + 1;
        let full: usize = selected.iter().map(|line| line.chars().count() + 1).sum();
        if head_chars + full <= FETCH_MAX_CHARS {
            return Shown { lines: selected.to_vec(), last: end, is_cut: false };
        }
        let budget = FETCH_MAX_CHARS.saturating_sub(head_chars + self.tail(end + 1).chars().count() + 1);
        let mut used = 0;
        let mut lines: Vec<String> = Vec::new();
        for line in selected {
            let cost = line.chars().count() + 1;
            if used + cost > budget {
                break;
            }
            used += cost;
            lines.push(line.clone());
        }
        if lines.is_empty() {
            lines.extend(selected.first().cloned());
        }
        Shown { last: start + lines.len(), lines, is_cut: true }
    }

    fn head(&self, first: usize, last: usize, note: &str) -> String {
        let total = thousands(self.body.len());
        format!("{}\n{}\n{} (lines {}-{} of {total}):{note}", self.title, self.subject, self.label, thousands(first), thousands(last))
    }

    fn tail(&self, next_line: usize) -> String {
        format!("[cut at {} characters · fetch {} from_line {next_line} for the rest]", thousands(FETCH_MAX_CHARS), self.key)
    }

    /// Images come back only from a read without `from_line`; a ranged read says what it left out.
    fn images_note(&self, has_from_line: bool) -> String {
        if !has_from_line || self.image_count == 0 {
            return String::new();
        }
        format!(" · {} images not shown (fetch {} without from_line)", thousands(self.image_count), self.key)
    }
}

fn lines_of(text: &str) -> Vec<String> {
    let mut lines = Vec::new();
    push_lines(&mut lines, text);
    lines
}

/// The lines of the text, a line over LONG_LINE_PIECE_CHARS split into pieces of that many characters.
fn push_lines(body: &mut Vec<String>, text: &str) {
    for line in text.lines() {
        let mut rest = line;
        while let Some((at, _)) = rest.char_indices().nth(LONG_LINE_PIECE_CHARS) {
            body.push(rest[..at].to_owned());
            rest = &rest[at..];
        }
        body.push(rest.to_owned());
    }
}

/// The input as received with each long value shown as a placeholder, on one line and cut at 2,000 characters.
fn shown_input(input: &str, longs: &[LongString]) -> String {
    let splices = longs.iter().map(|long| Splice { range: long.range.clone(), with: LONG_VALUE_PLACEHOLDER.to_owned() }).collect();
    let shown = splice::apply_str(input, splices).unwrap_or_else(|_| input.to_owned());
    clip(&one_line(&shown), INPUT_SHOWN_MAX_CHARS)
}

/// A header line holds one line however the text it quotes was written.
fn one_line(text: &str) -> String {
    text.replace(['\n', '\r'], " ")
}

/// The result's base64 images as MCP image blocks, in the order they were sent.
fn image_blocks(result_json: Option<&str>) -> Vec<Value> {
    let Some(Ok(Value::Array(elements))) = result_json.map(serde_json::from_str::<Value>) else { return Vec::new() };
    elements
        .iter()
        .filter(|element| element["type"] == "image" && element["source"]["type"] == "base64")
        .filter_map(|element| {
            let data = element["source"]["data"].as_str()?;
            let media_type = element["source"]["media_type"].as_str()?;
            Some(json!({"type": "image", "data": data, "mimeType": media_type}))
        })
        .collect()
}