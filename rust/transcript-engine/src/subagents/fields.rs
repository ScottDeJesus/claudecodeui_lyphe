//! The keys of a subagent row the reader looks at, each kept as its raw JSON, and the JavaScript
//! readings of a raw value the Node reader made: a string's text, `String(value ?? fallback)`.

use serde::{Deserialize, Deserializer};
use serde_json::value::RawValue;
use serde_json::Value;

/// Claude Code's own marker for a stopped turn, written as a user row: "[Request interrupted by user]"
/// and "… for tool use".
const INTERRUPTION_MARKER: &str = "[Request interrupted by user";

pub(super) type Raw<'a> = Option<&'a RawValue>;

/// A key that is present keeps its raw value, null included: serde reads a null Option as absent, and
/// a tool's `"input":null` is handed on as written.
fn present<'a, 'de: 'a, D: Deserializer<'de>>(deserializer: D) -> Result<Option<&'a RawValue>, D::Error> {
    <&'a RawValue as Deserialize<'de>>::deserialize(deserializer).map(Some)
}

#[derive(Deserialize)]
pub(super) struct RowFields<'a> {
    #[serde(rename = "type", borrow, default, deserialize_with = "present")]
    pub(super) kind: Raw<'a>,
    #[serde(borrow, default, deserialize_with = "present")]
    pub(super) timestamp: Raw<'a>,
    #[serde(rename = "isApiErrorMessage", borrow, default, deserialize_with = "present")]
    pub(super) is_api_error_message: Raw<'a>,
    #[serde(borrow, default, deserialize_with = "present")]
    pub(super) uuid: Raw<'a>,
    #[serde(borrow, default, deserialize_with = "present")]
    pub(super) message: Raw<'a>,
}

#[derive(Deserialize)]
pub(super) struct MessageFields<'a> {
    #[serde(borrow, default, deserialize_with = "present")]
    pub(super) role: Raw<'a>,
    #[serde(borrow, default, deserialize_with = "present")]
    pub(super) model: Raw<'a>,
    #[serde(borrow, default, deserialize_with = "present")]
    pub(super) stop_reason: Raw<'a>,
    #[serde(borrow, default, deserialize_with = "present")]
    pub(super) usage: Raw<'a>,
    #[serde(borrow, default, deserialize_with = "present")]
    pub(super) id: Raw<'a>,
    #[serde(borrow, default, deserialize_with = "present")]
    pub(super) content: Raw<'a>,
}

#[derive(Deserialize)]
pub(super) struct PartFields<'a> {
    #[serde(rename = "type", borrow, default, deserialize_with = "present")]
    pub(super) kind: Raw<'a>,
    #[serde(borrow, default, deserialize_with = "present")]
    pub(super) id: Raw<'a>,
    #[serde(borrow, default, deserialize_with = "present")]
    pub(super) name: Raw<'a>,
    #[serde(borrow, default, deserialize_with = "present")]
    pub(super) input: Raw<'a>,
    #[serde(borrow, default, deserialize_with = "present")]
    pub(super) text: Raw<'a>,
    #[serde(borrow, default, deserialize_with = "present")]
    pub(super) thinking: Raw<'a>,
    #[serde(borrow, default, deserialize_with = "present")]
    pub(super) tool_use_id: Raw<'a>,
    #[serde(borrow, default, deserialize_with = "present")]
    pub(super) content: Raw<'a>,
    #[serde(borrow, default, deserialize_with = "present")]
    pub(super) is_error: Raw<'a>,
}

/// One element of a tool result's content array, read for its text.
#[derive(Deserialize)]
pub(super) struct TextField<'a> {
    #[serde(borrow, default, deserialize_with = "present")]
    pub(super) text: Raw<'a>,
}

/// One element of a message's content array. A null element stops the row's walk where the Node
/// reader threw reading its type; any other non-object is passed over.
pub(super) enum Part<'a> {
    Object(PartFields<'a>),
    Null,
    Other,
}

impl<'a> Part<'a> {
    fn of(raw: &'a RawValue) -> Self {
        match raw.get().as_bytes().first() {
            Some(b'{') => serde_json::from_str(raw.get()).map_or(Part::Other, Part::Object),
            Some(b'n') => Part::Null,
            _ => Part::Other,
        }
    }

    pub(super) fn is_interruption_marker(&self) -> bool {
        let Part::Object(part) = self else { return false };
        decoded(part.kind).as_deref() == Some("text") && decoded(part.text).is_some_and(|text| text.starts_with(INTERRUPTION_MARKER))
    }
}

pub(super) fn parts_of(content: Raw<'_>) -> Option<Vec<Part<'_>>> {
    let content = content.filter(|raw| raw.get().starts_with('['))?;
    let elements: Vec<&RawValue> = serde_json::from_str(content.get()).ok()?;
    Some(elements.into_iter().map(Part::of).collect())
}

/// JavaScript's `String(value ?? fallback)` for the shapes these keys are written in: a string reads as
/// itself, a number or a boolean as its text, a missing key or null as the fallback. An object or an
/// array is never written there; it reads as the fallback too.
pub(super) fn js_string(raw: Raw<'_>, fallback: &str) -> String {
    let Some(raw) = raw else { return fallback.to_owned() };
    match raw.get().as_bytes().first() {
        Some(b'"') => decode_string(raw.get()),
        Some(b'n' | b'{' | b'[') | None => fallback.to_owned(),
        Some(_) => raw.get().to_owned(),
    }
}

/// The text of a raw value that is a string.
pub(super) fn decoded(raw: Raw<'_>) -> Option<String> {
    raw.filter(|raw| is_string(raw)).map(|raw| decode_string(raw.get()))
}

/// A JSON string literal's text. JSON.parse accepts a lone UTF-16 surrogate escape (§\ud83d§ with no
/// low half) and serde_json refuses it; such an escape reads as U+FFFD, so the text is never lost.
pub(super) fn decode_string(literal: &str) -> String {
    serde_json::from_str(literal)
        .or_else(|_| serde_json::from_str(&replace_lone_surrogates(literal)))
        .unwrap_or_default()
}

/// The literal with every surrogate escape that is not half of a pair replaced by §\ufffd§.
fn replace_lone_surrogates(literal: &str) -> String {
    let surrogate_at = |at: usize| -> Option<u16> {
        let escape = literal.get(at..at + 6)?;
        let unit = u16::from_str_radix(escape.strip_prefix("\\u")?, 16).ok()?;
        (0xD800..=0xDFFF).contains(&unit).then_some(unit)
    };
    let mut out = String::with_capacity(literal.len());
    let mut at = 0;
    while let Some(offset) = literal[at..].find('\\') {
        out.push_str(&literal[at..at + offset]);
        at += offset;
        match surrogate_at(at) {
            Some(high) if high < 0xDC00 && surrogate_at(at + 6).is_some_and(|low| low >= 0xDC00) => {
                out.push_str(&literal[at..at + 12]);
                at += 12;
            }
            Some(_) => {
                out.push_str("\\ufffd");
                at += 6;
            }
            None => {
                // Any other escape is two characters; copying both keeps an escaped backslash whole.
                let end = literal[at + 1..].chars().next().map_or(literal.len(), |next| at + 1 + next.len_utf8());
                out.push_str(&literal[at..end]);
                at = end;
            }
        }
    }
    out.push_str(&literal[at..]);
    out
}

pub(super) fn is_string(raw: &RawValue) -> bool {
    raw.get().starts_with('"')
}

pub(super) fn is_null(raw: &RawValue) -> bool {
    raw.get() == "null"
}

pub(super) fn json_string(text: &str) -> String {
    Value::from(text).to_string()
}
