//! What counts as heavy, and the long strings of an input, found in place.

use std::ops::Range;

use serde::Deserialize;

use crate::config::{HEAVY_INPUT_CHARS, HEAVY_RESULT_CHARS};

/// A tool result's content, read for its text and its images.
pub struct ResultView {
    pub text: Option<String>,
    pub images: usize,
    /// The content holds a block that is neither text nor an image: it is left as sent.
    pub other: bool,
}

impl ResultView {
    pub fn text_chars(&self) -> usize {
        self.text.as_deref().map_or(0, |text| text.chars().count())
    }

    pub fn is_heavy(&self) -> bool {
        !self.other && (self.images > 0 || self.text_chars() > HEAVY_RESULT_CHARS)
    }
}

#[derive(Deserialize)]
struct ElementWire {
    #[serde(rename = "type", default)]
    kind: Option<String>,
    #[serde(default)]
    text: Option<String>,
}

/// Reads a result's `content` value as received: a string, or an array of blocks.
pub fn result_view(raw: Option<&str>) -> ResultView {
    let mut view = ResultView { text: None, images: 0, other: false };
    let Some(raw) = raw.map(str::trim) else { return view };
    if raw.starts_with('"') {
        view.text = serde_json::from_str::<String>(raw).ok();
        view.other = view.text.is_none();
    } else if raw.starts_with('[') {
        read_blocks(raw, &mut view);
    } else if raw != "null" {
        view.other = true;
    }
    view
}

fn read_blocks(raw: &str, view: &mut ResultView) {
    let Ok(elements) = serde_json::from_str::<Vec<ElementWire>>(raw) else {
        view.other = true;
        return;
    };
    let mut texts: Vec<String> = Vec::new();
    for element in elements {
        match element.kind.as_deref() {
            Some("text") => texts.push(element.text.unwrap_or_default()),
            Some("image") => view.images += 1,
            _ => view.other = true,
        }
    }
    if !texts.is_empty() {
        view.text = Some(texts.join("\n"));
    }
}

/// A string value of an input that is over HEAVY_INPUT_CHARS.
pub struct LongString {
    /// Where its literal (quotes included) sits in the input as received.
    pub range: Range<usize>,
    /// The key that holds it.
    pub field: String,
    pub chars: usize,
    pub value: String,
}

struct Frame {
    is_object: bool,
    key: Option<String>,
    expects_key: bool,
}

const FIELD_WHEN_UNKEYED: &str = "input";

/// Every string value over HEAVY_INPUT_CHARS at any depth, in document order. Keys are never values.
pub fn long_strings(input: &str) -> Vec<LongString> {
    let bytes = input.as_bytes();
    let mut found = Vec::new();
    let mut stack: Vec<Frame> = Vec::new();
    let mut at = 0;
    while at < bytes.len() {
        match bytes[at] {
            b'"' => {
                let end = string_end(bytes, at);
                read_string(input, at..end, &mut stack, &mut found);
                at = end;
                continue;
            }
            b'{' => stack.push(Frame { is_object: true, key: None, expects_key: true }),
            b'[' => stack.push(Frame { is_object: false, key: None, expects_key: false }),
            b'}' | b']' => {
                stack.pop();
            }
            b',' => {
                if let Some(frame) = stack.last_mut().filter(|frame| frame.is_object) {
                    frame.expects_key = true;
                }
            }
            _ => {}
        }
        at += 1;
    }
    found
}

fn read_string(input: &str, literal: Range<usize>, stack: &mut [Frame], found: &mut Vec<LongString>) {
    let Some(text) = input.get(literal.clone()) else { return };
    if let Some(frame) = stack.last_mut().filter(|frame| frame.is_object && frame.expects_key) {
        frame.key = serde_json::from_str::<String>(text).ok();
        frame.expects_key = false;
        return;
    }
    // The literal's bytes are at least its characters plus two quotes, so a short one cannot be long.
    if text.len() <= HEAVY_INPUT_CHARS + 2 {
        return;
    }
    let Ok(value) = serde_json::from_str::<String>(text) else { return };
    let chars = value.chars().count();
    if chars > HEAVY_INPUT_CHARS {
        let field = stack
            .iter()
            .rev()
            .find(|frame| frame.is_object)
            .and_then(|frame| frame.key.clone())
            .unwrap_or_else(|| FIELD_WHEN_UNKEYED.to_owned());
        found.push(LongString { range: literal, field, chars, value });
    }
}

/// The index just past the closing quote of the string literal opening at `start`.
fn string_end(bytes: &[u8], start: usize) -> usize {
    let mut at = start + 1;
    while at < bytes.len() {
        match bytes[at] {
            b'\\' => at += 2,
            b'"' => return at + 1,
            _ => at += 1,
        }
    }
    bytes.len()
}