//! The short forms written into a body in place of a heavy tool result, a long input value or a fetch result.

use serde_json::Value;

const ARG_FIELDS: [&str; 8] = ["file_path", "path", "pattern", "command", "url", "query", "prompt", "description"];
const ARG_MAX_CHARS: usize = 80;
const LAST_LINE_MAX_CHARS: usize = 100;
const READ_START_MAX_CHARS: usize = 70;
const BEGINS_MAX_CHARS: usize = 80;
const READ_TOOL: &str = "Read";

/// What a result's short form says about the call and what came back.
pub struct ResultFacts<'a> {
    pub key: &'a str,
    pub tool: &'a str,
    pub arg: Option<(&'static str, String)>,
    pub is_error: bool,
    pub text: Option<&'a str>,
    pub images: usize,
}

pub fn result_form(facts: &ResultFacts<'_>) -> String {
    let key = facts.key;
    let mut form = format!("[lean {key}] {}", if facts.is_error { "error" } else { "ok" });
    let text = facts.text.filter(|text| !text.is_empty());
    if let Some(text) = text {
        form += &format!(" · {} lines · {} chars", thousands(text.lines().count()), thousands(text.chars().count()));
    }
    if facts.images > 0 {
        form += &format!(" · {} images", thousands(facts.images));
    }
    let tool = facts.tool;
    let subject = facts.arg.as_ref().map(|(field, value)| format!(" for {field}={value}")).unwrap_or_default();
    form += &format!(" · the complete {tool} result{subject}, seen in full when it ran and now kept in this chat's store (fetch {key})");
    if let Some(text) = text {
        form += &tail_of(tool, text);
    }
    form
}

fn tail_of(tool: &str, text: &str) -> String {
    if tool == READ_TOOL {
        let first = text.lines().map(|line| strip_line_number(line.trim())).find(|line| !line.is_empty()).unwrap_or("");
        return format!(" · starts: \"{}\"", clip(first, READ_START_MAX_CHARS));
    }
    let last = text.lines().map(str::trim).rev().find(|line| !line.is_empty()).unwrap_or("");
    format!(" · last: \"{}\"", clip(last, LAST_LINE_MAX_CHARS))
}

/// A line of a Read result opens with its number and an arrow or a tab; the number is not content.
fn strip_line_number(line: &str) -> &str {
    let rest = line.trim_start_matches(|character: char| character.is_ascii_digit());
    if rest.len() == line.len() {
        return line;
    }
    rest.strip_prefix('→').or_else(|| rest.strip_prefix('\t')).map_or(line, str::trim)
}

pub fn input_form(key: &str, tool: &str, field: &str, chars: usize, value: &str) -> String {
    let begins = clip(first_non_empty_line(value), BEGINS_MAX_CHARS);
    format!(
        "[lean {key} · {} chars] the complete \"{field}\" value of the {tool} call, sent in full as written and now kept in this chat's store (fetch {key}) · begins: \"{begins}\"",
        thousands(chars)
    )
}

pub fn pointer_form(key: &str, first: &str, last: &str, total: &str) -> String {
    format!("[lean {key}] fetched during that turn (lines {first}–{last} of {total}) · the original is still in this chat's store · fetch {key} again if you need it")
}

/// The numbers a fetch answer's third line carries: `... (lines A-B of T):`.
pub struct FetchHeader {
    pub key: String,
    pub first: String,
    pub last: String,
    pub total: String,
}

/// Reads `key kN · ...` on line 1 and `(lines A-B of T):` on line 3; `None` when the text is not a fetch answer.
pub fn fetch_header(text: &str) -> Option<FetchHeader> {
    let mut lines = text.lines();
    let key = lines.next()?.strip_prefix("key ")?.split(" · ").next()?;
    let is_key = key.strip_prefix('k').is_some_and(|digits| !digits.is_empty() && digits.bytes().all(|byte| byte.is_ascii_digit()));
    if !is_key {
        return None;
    }
    let third = lines.nth(1)?;
    let after_open = third.get(third.find("(lines ")? + "(lines ".len()..)?;
    let (range, rest) = after_open.split_once(" of ")?;
    let (first, last) = range.split_once('-')?;
    let total = rest.split_once("):")?.0;
    let is_number = |text: &str| !text.is_empty() && text.bytes().all(|byte| byte.is_ascii_digit() || byte == b',');
    if !(is_number(first) && is_number(last) && is_number(total)) {
        return None;
    }
    Some(FetchHeader { key: key.to_owned(), first: first.to_owned(), last: last.to_owned(), total: total.to_owned() })
}

/// The first string field present of the call's input, from the fixed list, as `(field, first line)`.
pub fn arg_of(input: &Value) -> Option<(&'static str, String)> {
    ARG_FIELDS.iter().find_map(|field| {
        let value = input.get(*field)?.as_str()?;
        Some((*field, clip(value.lines().next().unwrap_or(""), ARG_MAX_CHARS)))
    })
}

pub fn first_non_empty_line(text: &str) -> &str {
    text.lines().map(str::trim).find(|line| !line.is_empty()).unwrap_or("")
}

/// The first `max` characters; a cut adds nothing.
pub fn clip(text: &str, max: usize) -> String {
    text.chars().take(max).collect()
}

pub fn thousands(number: usize) -> String {
    let digits = number.to_string();
    let mut grouped = String::with_capacity(digits.len() + digits.len() / 3);
    for (position, digit) in digits.chars().enumerate() {
        if position > 0 && (digits.len() - position) % 3 == 0 {
            grouped.push(',');
        }
        grouped.push(digit);
    }
    grouped
}

/// A JSON string literal, quotes included.
pub fn json_string(text: &str) -> String {
    Value::String(text.to_owned()).to_string()
}

/// What goes between the quotes of a JSON string literal.
pub fn json_string_body(text: &str) -> String {
    let literal = json_string(text);
    literal.get(1..literal.len().saturating_sub(1)).unwrap_or("").to_owned()
}