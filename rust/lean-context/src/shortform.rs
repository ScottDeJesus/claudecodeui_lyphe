//! The short-form rules: which finished tool calls are worth recording, and the short input and short result that
//! stand in for a recorded call in later requests. Every form is made by rule; nothing here calls a model.

use std::fmt;

use serde_json::Value;

/// An input string longer than this is kept in the store and referenced from the short input.
const INPUT_STRING_LIMIT_CHARS: usize = 200;
/// A result text longer than this is kept in the store and summarised by the short result.
const RESULT_TEXT_LIMIT_CHARS: usize = 240;
const DESCRIPTION_MIN_CHARS: usize = 12;
const DESCRIPTION_MIN_WORDS: usize = 3;
const DESCRIPTION_FIELDS: [&str; 2] = ["description", "intent"];
/// The cut of the first line that follows a reference when the call carries no usable description.
const REFERENCE_HINT_MAX_CHARS: usize = 80;
const RESULT_LINE_MAX_CHARS: usize = 100;
const EXIT_CODE_PREFIX: &str = "Exit code ";

/// A tool result's content as the rules read it: its text blocks joined by newlines, and how many images it holds.
pub struct ResultBody {
    pub text: String,
    pub image_count: usize,
}

impl ResultBody {
    pub fn from_content(content: &Value) -> Self {
        let Value::Array(blocks) = content else {
            let text = content.as_str().unwrap_or_default().to_owned();
            return Self { text, image_count: 0 };
        };
        let mut texts = Vec::new();
        let mut image_count = 0;
        for block in blocks {
            match block.get("type").and_then(Value::as_str) {
                Some("text") => texts.push(block.get("text").and_then(Value::as_str).unwrap_or_default()),
                Some("image") => image_count += 1,
                _ => {}
            }
        }
        Self { text: texts.join("\n"), image_count }
    }

    fn char_count(&self) -> usize {
        self.text.chars().count()
    }
}

/// A call is recorded when its input holds a long string, its result's text is long, or its result holds an image.
pub fn is_worth_recording(input: &Value, result: &ResultBody) -> bool {
    has_long_string(input) || result.char_count() > RESULT_TEXT_LIMIT_CHARS || result.image_count > 0
}

/// The input's description or intent field when it says more than the tool's name: at least 12 characters and
/// 3 words, compared with the name on lowercase letters and digits only (for mcp__x__y the name is y).
pub fn usable_description(tool: &str, input: &Value) -> Option<String> {
    let tool_name = comparable(display_name(tool));
    DESCRIPTION_FIELDS
        .iter()
        .filter_map(|field| input.get(*field).and_then(Value::as_str))
        .map(str::trim)
        .find(|text| {
            text.chars().count() >= DESCRIPTION_MIN_CHARS
                && text.split_whitespace().count() >= DESCRIPTION_MIN_WORDS
                && comparable(text) != tool_name
        })
        .map(str::to_owned)
}

/// The input with every string over the limit replaced by `[lean k7 · 4,213 chars]`, the string's first non-empty
/// line following when the call has no usable description. None when no string was over the limit.
pub fn short_input(key: &str, tool: &str, input: &Value) -> Option<Value> {
    if !has_long_string(input) {
        return None;
    }
    let adds_first_line = usable_description(tool, input).is_none();
    Some(replace_long_strings(input, key, adds_first_line))
}

/// `[lean k7] <status> · <n> lines · <chars> chars`, then the last non-empty line for an ok result or the first
/// line for any other. None when the result is short and holds no image.
pub fn short_result(key: &str, result: &ResultBody, is_error: bool) -> Option<String> {
    if result.char_count() <= RESULT_TEXT_LIMIT_CHARS && result.image_count == 0 {
        return None;
    }
    let status = Status::of(&result.text, is_error);
    let line_count = group_thousands(result.text.lines().count());
    let char_count = group_thousands(result.char_count());
    let mut short = format!("[lean {key}] {status} · {line_count} lines · {char_count} chars");
    if result.image_count > 0 {
        let noun = if result.image_count == 1 { "image" } else { "images" };
        short.push_str(&format!(" · {} {noun}", result.image_count));
    }
    let quoted = match status {
        Status::Ok => last_line(&result.text).map(|line| ("last", line)),
        Status::Error | Status::Exit(_) => first_line(&result.text).map(|line| ("first", line)),
    };
    if let Some((label, line)) = quoted {
        short.push_str(&format!(" · {label}: \"{}\"", cut(line, RESULT_LINE_MAX_CHARS)));
    }
    Some(short)
}

/// Every string of the input, joined by newlines: what search reads of an input.
pub fn input_text(input: &Value) -> String {
    let mut strings = Vec::new();
    collect_strings(input, &mut strings);
    strings.join("\n")
}

/// The first non-empty line of the input's strings, cut as a reference's hint is: what search shows for a call that
/// has no usable description.
pub fn input_first_line(input: &Value) -> Option<String> {
    first_line(&input_text(input)).map(|line| cut(line, REFERENCE_HINT_MAX_CHARS))
}

pub enum Status {
    Ok,
    Error,
    Exit(String),
}

impl Status {
    /// `exit N` when the text begins `Exit code N`, `error` when the result is marked an error, else `ok`.
    pub fn of(text: &str, is_error: bool) -> Self {
        if let Some(code) = exit_code(text) {
            return Self::Exit(code);
        }
        if is_error {
            Self::Error
        } else {
            Self::Ok
        }
    }
}

impl fmt::Display for Status {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Ok => formatter.write_str("ok"),
            Self::Error => formatter.write_str("error"),
            Self::Exit(code) => write!(formatter, "exit {code}"),
        }
    }
}

fn exit_code(text: &str) -> Option<String> {
    let rest = text.strip_prefix(EXIT_CODE_PREFIX)?;
    let sign_len = usize::from(rest.starts_with('-'));
    let digit_count = rest[sign_len..].chars().take_while(char::is_ascii_digit).count();
    (digit_count > 0).then(|| rest[..sign_len + digit_count].to_owned())
}

fn first_line(text: &str) -> Option<&str> {
    non_empty_lines(text).next()
}

fn last_line(text: &str) -> Option<&str> {
    non_empty_lines(text).last()
}

fn non_empty_lines(text: &str) -> impl Iterator<Item = &str> {
    text.lines().map(str::trim).filter(|line| !line.is_empty())
}

fn has_long_string(value: &Value) -> bool {
    match value {
        Value::String(text) => text.chars().count() > INPUT_STRING_LIMIT_CHARS,
        Value::Array(items) => items.iter().any(has_long_string),
        Value::Object(fields) => fields.values().any(has_long_string),
        _ => false,
    }
}

fn replace_long_strings(value: &Value, key: &str, adds_first_line: bool) -> Value {
    match value {
        Value::String(text) if text.chars().count() > INPUT_STRING_LIMIT_CHARS => {
            Value::String(reference(key, text, adds_first_line))
        }
        Value::Array(items) => Value::Array(items.iter().map(|item| replace_long_strings(item, key, adds_first_line)).collect()),
        Value::Object(fields) => Value::Object(
            fields
                .iter()
                .map(|(name, item)| (name.clone(), replace_long_strings(item, key, adds_first_line)))
                .collect(),
        ),
        other => other.clone(),
    }
}

fn reference(key: &str, text: &str, adds_first_line: bool) -> String {
    let mut reference = format!("[lean {key} · {} chars]", group_thousands(text.chars().count()));
    if let Some(line) = non_empty_lines(text).next().filter(|_| adds_first_line) {
        reference.push(' ');
        reference.push_str(&cut(line, REFERENCE_HINT_MAX_CHARS));
    }
    reference
}

fn collect_strings<'a>(value: &'a Value, strings: &mut Vec<&'a str>) {
    match value {
        Value::String(text) => strings.push(text),
        Value::Array(items) => items.iter().for_each(|item| collect_strings(item, strings)),
        Value::Object(fields) => fields.values().for_each(|item| collect_strings(item, strings)),
        _ => {}
    }
}

fn display_name(tool: &str) -> &str {
    tool.strip_prefix("mcp__").and_then(|rest| rest.split_once("__")).map_or(tool, |(_, name)| name)
}

fn comparable(text: &str) -> String {
    text.chars().flat_map(char::to_lowercase).filter(char::is_ascii_alphanumeric).collect()
}

fn cut(line: &str, max_chars: usize) -> String {
    line.chars().take(max_chars).collect()
}

fn group_thousands(count: usize) -> String {
    let digits = count.to_string();
    let mut grouped = String::with_capacity(digits.len() + digits.len() / 3);
    for (index, digit) in digits.chars().enumerate() {
        if index > 0 && (digits.len() - index) % 3 == 0 {
            grouped.push(',');
        }
        grouped.push(digit);
    }
    grouped
}

