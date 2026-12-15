//! fetch: the original call and result behind a short form's key, the result's text read through a line window and
//! its images returned as MCP image content. One answer's text is bounded, so a long line or a long window is cut
//! where its label says, never poured whole into the model's context.

use std::ops::Range;

use rmcp::model::{CallToolResult, ContentBlock, JsonObject, Tool};
use serde_json::{json, Value};

use super::{json_object, one_line, refusal, whole_number};
use crate::shortform::{self, ResultBody, Status};
use crate::store::{lock, ChatId, StoreError, StoredCall, Stores};

pub const NAME: &str = "fetch";
const DESCRIPTION: &str = "The original tool call and result behind a short form of this chat: [lean k7] ... \
stands for a result, [lean k7 · N chars] for a long input value. Answers a header line, the input as indented JSON, \
then the result's text; from_line and max_lines read part of a long result. One answer holds at most 40000 \
characters: a longer window is cut where its label says. Images come back as images.";
/// One answer's text stays well under the CLI's MCP output ceiling (25,000 tokens by default): fetch brings back a
/// part of a kept result, never the whole of a long one into the model's context.
const ANSWER_MAX_CHARS: usize = 40_000;
/// The input's JSON takes at most half the answer; the result's window gets what is left.
const INPUT_MAX_CHARS: usize = ANSWER_MAX_CHARS / 2;
const HEADER_DESCRIPTION_MAX_CHARS: usize = 200;
/// Room kept for the result's label line, which is written once the cut is known.
const LABEL_RESERVE_CHARS: usize = 200;

pub fn tool() -> Tool {
    let schema = json!({
        "type": "object",
        "properties": {
            "key": {"type": "string", "description": "The key of a short form: k7 of [lean k7] or [lean k7 · N chars]."},
            "from_line": {"type": "integer", "minimum": 1, "description": "The first line of the result to show (default 1)."},
            "max_lines": {"type": "integer", "minimum": 1, "description": "How many lines of the result to show (default all)."}
        },
        "required": ["key"]
    });
    Tool::new(NAME, DESCRIPTION, json_object(schema))
}

/// The call behind the key: a header line, its input as indented JSON, then its result through the asked line window.
pub fn answer(stores: &Stores, chat: &ChatId, arguments: &JsonObject) -> CallToolResult {
    let request = match FetchRequest::parse(arguments) {
        Ok(request) => request,
        Err(problem) => return refusal(problem),
    };
    match stored_call(stores, chat, &request.key) {
        Ok(Some(call)) => render_call(&request, &call).map_or_else(refusal, CallToolResult::success),
        Ok(None) => refusal(format!("no {} in this chat's store", request.key)),
        Err(error) => refusal(format!("the store of chat {} could not be read: {error}", chat.as_str())),
    }
}

struct FetchRequest {
    key: String,
    from_line: usize,
    max_lines: Option<usize>,
}

impl FetchRequest {
    fn parse(arguments: &JsonObject) -> Result<Self, String> {
        let key = arguments
            .get("key")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|key| !key.is_empty())
            .ok_or("fetch needs key: the k7 of a [lean k7] short form")?;
        let from_line = whole_number(arguments, "from_line")?.unwrap_or(1);
        Ok(Self { key: key.to_owned(), from_line, max_lines: whole_number(arguments, "max_lines")? })
    }
}

fn stored_call(stores: &Stores, chat: &ChatId, key: &str) -> Result<Option<StoredCall>, StoreError> {
    let Some(shared) = stores.existing(chat)? else { return Ok(None) };
    let store = lock(&shared);
    store.call_by_key(key)
}

/// The header line, the input as indented JSON, then the result's text through the line window, its images after.
fn render_call(request: &FetchRequest, call: &StoredCall) -> Result<Vec<ContentBlock>, String> {
    let description = shortform::usable_description(&call.tool, &call.input)
        .map_or_else(|| "-".to_owned(), |text| one_line(&text).chars().take(HEADER_DESCRIPTION_MAX_CHARS).collect());
    let input = serde_json::to_string_pretty(&call.input)
        .map_err(|error| format!("the input of {} could not be printed: {error}", request.key))?;
    let mut text = format!("{} · {} · {description}\ninput:\n{}\n", request.key, call.tool, bounded_input(input));
    let body = ResultBody::from_content(&call.result_content);
    let status = Status::of(&body.text, call.is_error);
    // Each line keeps its own ending (\n or \r\n), so a window reads back the original text; the count is the one
    // the short result gives.
    let lines: Vec<&str> = body.text.split_inclusive('\n').collect();
    let window = line_window(request, lines.len())?;
    let room_chars = ANSWER_MAX_CHARS.saturating_sub(text.chars().count() + LABEL_RESERVE_CHARS);
    let shown = show_window(&lines, window, room_chars);
    text.push_str(&format!("result ({status}, {} lines; {}):", lines.len(), shown.label));
    if !shown.text.is_empty() {
        text.push('\n');
        text.push_str(&shown.text);
    }
    let mut content = vec![ContentBlock::text(text)];
    content.extend(images(&call.result_content, body.image_count));
    Ok(content)
}

/// The input's JSON, cut with a note where it passes its share of the answer.
fn bounded_input(pretty: String) -> String {
    let input_chars = pretty.chars().count();
    if input_chars <= INPUT_MAX_CHARS {
        return pretty;
    }
    let mut cut: String = pretty.chars().take(INPUT_MAX_CHARS).collect();
    cut.push_str(&format!("\n... the input is cut here, after {INPUT_MAX_CHARS} of its {input_chars} characters"));
    cut
}

/// The window's lines, counted from 0: from_line on, max_lines of them or to the last.
fn line_window(request: &FetchRequest, line_count: usize) -> Result<Range<usize>, String> {
    if line_count == 0 {
        return Ok(0..0);
    }
    if request.from_line > line_count {
        return Err(format!("{}'s result has {line_count} lines; from_line {} is past the last", request.key, request.from_line));
    }
    let last = request.max_lines.map_or(line_count, |max| line_count.min(request.from_line.saturating_add(max - 1)));
    Ok(request.from_line - 1..last)
}

/// What a fetch shows of its window, and the words its label names that with.
struct Shown {
    text: String,
    label: String,
}

/// The window's lines whole while they fit the room. The first line that does not fit ends the window before it;
/// when that is the window's own first line, its start is shown, so a single line of any length can still be read.
fn show_window(lines: &[&str], window: Range<usize>, room_chars: usize) -> Shown {
    if window.is_empty() {
        return Shown { text: String::new(), label: "no lines shown".to_owned() };
    }
    let (first, last) = (window.start + 1, window.end);
    let mut text = String::new();
    let mut used_chars = 0;
    for (offset, line) in lines[window].iter().enumerate() {
        let line_chars = line.chars().count();
        if used_chars + line_chars <= room_chars {
            text.push_str(line);
            used_chars += line_chars;
            continue;
        }
        let number = first + offset;
        if offset > 0 {
            let label = format!("lines {first}-{} shown; the {ANSWER_MAX_CHARS}-character bound stopped it before line {number}", number - 1);
            return Shown { text, label };
        }
        text.extend(line.chars().take(room_chars));
        let content_chars = line.trim_end_matches(['\n', '\r']).chars().count();
        let label = format!("lines {first}-{first} shown, line {first} cut after {room_chars} of its {content_chars} characters");
        return Shown { text, label };
    }
    Shown { text, label: format!("lines {first}-{last} shown") }
}

/// The result's images as MCP image content. The CLI's results carry images as base64 sources; an image of any other
/// kind is named in a text block rather than dropped unseen.
fn images(result_content: &Value, image_count: usize) -> Vec<ContentBlock> {
    let Value::Array(blocks) = result_content else { return Vec::new() };
    let mut images: Vec<ContentBlock> = blocks.iter().filter_map(base64_image).collect();
    let not_returned = image_count.saturating_sub(images.len());
    if not_returned > 0 {
        images.push(ContentBlock::text(format!("{not_returned} image(s) of this result hold no base64 data and are not returned")));
    }
    images
}

fn base64_image(block: &Value) -> Option<ContentBlock> {
    if block.get("type").and_then(Value::as_str) != Some("image") {
        return None;
    }
    let source = block.get("source")?;
    let data = source.get("data").and_then(Value::as_str)?;
    let media_type = source.get("media_type").and_then(Value::as_str)?;
    Some(ContentBlock::image(data, media_type))
}
