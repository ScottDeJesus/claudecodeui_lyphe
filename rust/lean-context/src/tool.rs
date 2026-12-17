//! What a tool answers, and the reading of its arguments.

use serde_json::{json, Map, Value};

pub type Args = Map<String, Value>;

/// A tool's answer: content blocks and whether the call failed. A failed call is still an answer the model reads.
pub struct ToolResult {
    content: Vec<Value>,
    is_error: bool,
}

impl ToolResult {
    pub fn text(text: impl Into<String>) -> ToolResult {
        ToolResult { content: vec![json!({"type": "text", "text": text.into()})], is_error: false }
    }

    pub fn error(text: impl Into<String>) -> ToolResult {
        ToolResult { is_error: true, ..ToolResult::text(text) }
    }

    pub fn with_images(mut self, images: Vec<Value>) -> ToolResult {
        self.content.extend(images);
        self
    }

    pub fn into_value(self) -> Value {
        let mut answer = json!({"content": self.content});
        if self.is_error {
            answer["isError"] = Value::Bool(true);
        }
        answer
    }
}

pub fn required_text<'a>(args: &'a Args, name: &str) -> Result<&'a str, String> {
    match args.get(name).and_then(Value::as_str) {
        Some(text) if !text.trim().is_empty() => Ok(text),
        _ => Err(format!("{name} must be a non-empty string")),
    }
}

/// A whole number of 1 or more; `None` when the argument is absent.
pub fn optional_count(args: &Args, name: &str) -> Result<Option<usize>, String> {
    match args.get(name) {
        None | Some(Value::Null) => Ok(None),
        Some(value) => match value.as_u64().filter(|number| *number >= 1) {
            Some(number) => Ok(Some(usize::try_from(number).unwrap_or(usize::MAX))),
            None => Err(format!("{name} must be a whole number of 1 or more")),
        },
    }
}