//! One pass over a request body as received, into the byte spans the rewrite works with.
//! Nothing here is re-serialized: a span is a place in the body, and the body's own bytes stay the truth.

use std::borrow::Cow;
use std::collections::HashMap;
use std::ops::Range;

use serde::Deserialize;
use serde_json::value::RawValue;

use crate::fail::Fail;

#[derive(Debug, Clone, Copy)]
pub struct Span {
    pub start: usize,
    pub end: usize,
}

impl Span {
    pub fn range(self) -> Range<usize> {
        self.start..self.end
    }

    pub fn slice(self, text: &str) -> &str {
        text.get(self.start..self.end).unwrap_or("")
    }
}

pub struct Scan<'a> {
    pub text: &'a str,
    pub messages: Vec<Message<'a>>,
}

pub struct Message<'a> {
    pub role: Cow<'a, str>,
    pub content: Content<'a>,
}

pub enum Content<'a> {
    /// The content is one JSON string.
    Text(Span),
    Blocks(Vec<Block<'a>>),
    Other,
}

pub struct Block<'a> {
    pub span: Span,
    pub kind: Cow<'a, str>,
    pub id: Option<Cow<'a, str>>,
    pub name: Option<Cow<'a, str>>,
    pub tool_use_id: Option<Cow<'a, str>>,
    pub is_error: bool,
    pub input: Option<Span>,
    pub content: Option<Span>,
    pub text: Option<Span>,
    pub signature: Option<Cow<'a, str>>,
}

#[derive(Deserialize)]
struct TopWire<'a> {
    #[serde(borrow, default)]
    messages: Option<&'a RawValue>,
}

#[derive(Deserialize)]
struct MessageWire<'a> {
    #[serde(borrow, default)]
    role: Option<Cow<'a, str>>,
    #[serde(borrow, default)]
    content: Option<&'a RawValue>,
}

#[derive(Deserialize)]
struct BlockWire<'a> {
    #[serde(rename = "type", borrow, default)]
    kind: Option<Cow<'a, str>>,
    #[serde(borrow, default)]
    id: Option<Cow<'a, str>>,
    #[serde(borrow, default)]
    name: Option<Cow<'a, str>>,
    #[serde(borrow, default)]
    tool_use_id: Option<Cow<'a, str>>,
    #[serde(default)]
    is_error: Option<bool>,
    #[serde(borrow, default)]
    input: Option<&'a RawValue>,
    #[serde(borrow, default)]
    content: Option<&'a RawValue>,
    #[serde(borrow, default)]
    text: Option<&'a RawValue>,
    #[serde(borrow, default)]
    signature: Option<Cow<'a, str>>,
}

pub fn scan(body: &[u8]) -> Result<Scan<'_>, Fail> {
    let text = std::str::from_utf8(body).map_err(|_| Fail::Parse)?;
    let top: TopWire<'_> = serde_json::from_str(text).map_err(|_| Fail::Parse)?;
    let messages_raw = top.messages.ok_or(Fail::NoMessages)?;
    if !messages_raw.get().starts_with('[') {
        return Err(Fail::NoMessages);
    }
    let wires: Vec<MessageWire<'_>> = serde_json::from_str(messages_raw.get()).map_err(|_| Fail::Parse)?;
    let messages = wires.into_iter().map(|wire| message_of(text, wire)).collect::<Result<Vec<_>, Fail>>()?;
    Ok(Scan { text, messages })
}

fn message_of<'a>(text: &'a str, wire: MessageWire<'a>) -> Result<Message<'a>, Fail> {
    let content = match wire.content {
        Some(raw) => content_of(text, raw)?,
        None => Content::Other,
    };
    Ok(Message { role: wire.role.unwrap_or_default(), content })
}

fn content_of<'a>(text: &'a str, raw: &'a RawValue) -> Result<Content<'a>, Fail> {
    match raw.get().as_bytes().first() {
        Some(b'"') => Ok(Content::Text(span_of(text, raw)?)),
        Some(b'[') => {
            let raws: Vec<&RawValue> = serde_json::from_str(raw.get()).map_err(|_| Fail::Parse)?;
            let blocks = raws.into_iter().map(|block| block_of(text, block)).collect::<Result<Vec<_>, Fail>>()?;
            Ok(Content::Blocks(blocks))
        }
        _ => Ok(Content::Other),
    }
}

fn block_of<'a>(text: &'a str, raw: &'a RawValue) -> Result<Block<'a>, Fail> {
    let span = span_of(text, raw)?;
    // A block that is not an object has no fields to read; it stays in the array as the bytes it is.
    let wire: BlockWire<'_> = if raw.get().starts_with('{') {
        serde_json::from_str(raw.get()).map_err(|_| Fail::Parse)?
    } else {
        BlockWire { kind: None, id: None, name: None, tool_use_id: None, is_error: None, input: None, content: None, text: None, signature: None }
    };
    Ok(Block {
        span,
        kind: wire.kind.unwrap_or_default(),
        id: wire.id,
        name: wire.name,
        tool_use_id: wire.tool_use_id,
        is_error: wire.is_error.unwrap_or(false),
        input: wire.input.map(|value| span_of(text, value)).transpose()?,
        content: wire.content.map(|value| span_of(text, value)).transpose()?,
        text: wire.text.map(|value| span_of(text, value)).transpose()?,
        signature: wire.signature,
    })
}

/// Where a borrowed raw value sits in the body: it is a slice of it, so its address gives its offset.
fn span_of(text: &str, raw: &RawValue) -> Result<Span, Fail> {
    let value = raw.get();
    let start = (value.as_ptr() as usize).checked_sub(text.as_ptr() as usize).ok_or(Fail::Parse)?;
    let end = start + value.len();
    if text.get(start..end) == Some(value) {
        Ok(Span { start, end })
    } else {
        Err(Fail::Parse)
    }
}

impl Message<'_> {
    /// A turn starts at a user message that holds no `tool_result` block; a plain string counts.
    fn starts_turn(&self) -> bool {
        let answers_a_tool = matches!(&self.content, Content::Blocks(blocks) if blocks.iter().any(|block| block.kind == "tool_result"));
        self.role == "user" && !answers_a_tool
    }
}

impl Scan<'_> {
    /// The message ranges of every turn but the last (the current one), oldest first.
    /// Messages before the first turn start belong to the first turn.
    pub fn finished_turns(&self) -> Vec<Range<usize>> {
        let starts: Vec<usize> = (0..self.messages.len()).filter(|&index| self.messages[index].starts_turn()).collect();
        let finished = starts.len().saturating_sub(1);
        (0..finished)
            .map(|turn| {
                let begin = if turn == 0 { 0 } else { starts[turn] };
                begin..starts[turn + 1]
            })
            .collect()
    }
}

/// The `tool_result` blocks of a run of messages, by the id of the call they answer.
pub fn result_index<'s, 'a>(messages: &'s [Message<'a>]) -> HashMap<&'s str, &'s Block<'a>> {
    let mut index = HashMap::new();
    for message in messages {
        if let Content::Blocks(blocks) = &message.content {
            for block in blocks.iter().filter(|block| block.kind == "tool_result") {
                if let Some(id) = block.tool_use_id.as_deref() {
                    index.insert(id, block);
                }
            }
        }
    }
    index
}