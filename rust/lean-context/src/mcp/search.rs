//! search: the keys of the calls whose indexed text holds every word of a query, best first by bm25, one line each.

use rmcp::model::{CallToolResult, ContentBlock, JsonObject, Tool};
use serde_json::{json, Value};

use super::{json_object, one_line, refusal, whole_number};
use crate::shortform::{self, ResultBody};
use crate::store::{lock, ChatId, SearchHit, StoreError, Stores, TravellingResult};

pub const NAME: &str = "search";
const DESCRIPTION: &str = "Finds the keys of tool calls kept in this chat's store by words: every word of 3 or \
more characters must appear. One line per call, best match first: key, tool, description, short result and the \
passage that matched. fetch a key for the whole call.";
const LIMIT_DEFAULT: u32 = 10;
const LIMIT_MAX: u32 = 25;
/// The store indexes trigrams, so a shorter word could never match.
const WORD_MIN_CHARS: usize = 3;
const SNIPPET_MAX_CHARS: usize = 160;
const NO_MATCH: &str = "no match in this chat's store";

pub fn tool() -> Tool {
    let schema = json!({
        "type": "object",
        "properties": {
            "query": {"type": "string", "description": "The words to find; each word of 3 or more characters must appear."},
            "limit": {"type": "integer", "minimum": 1, "maximum": LIMIT_MAX, "default": LIMIT_DEFAULT,
                "description": "How many calls to list (1-25, default 10)."}
        },
        "required": ["query"]
    });
    Tool::new(NAME, DESCRIPTION, json_object(schema))
}

/// The calls whose indexed text holds every word of the query, one line each, best first.
pub fn answer(stores: &Stores, chat: &ChatId, arguments: &JsonObject) -> CallToolResult {
    let request = match SearchRequest::parse(arguments) {
        Ok(request) => request,
        Err(problem) => return refusal(problem),
    };
    match matching_calls(stores, chat, &request) {
        Ok(hits) if hits.is_empty() => CallToolResult::success(vec![ContentBlock::text(NO_MATCH)]),
        Ok(hits) => {
            let lines: Vec<String> = hits.iter().map(hit_line).collect();
            CallToolResult::success(vec![ContentBlock::text(lines.join("\n"))])
        }
        Err(error) => refusal(format!("the store of chat {} could not be searched: {error}", chat.as_str())),
    }
}

struct SearchRequest {
    fts_query: String,
    limit: u32,
}

impl SearchRequest {
    fn parse(arguments: &JsonObject) -> Result<Self, String> {
        let query = arguments.get("query").and_then(Value::as_str).ok_or("search needs query: the words to find")?;
        let fts_query =
            fts_query(query).ok_or_else(|| format!("search needs a word of {WORD_MIN_CHARS} or more characters; {query:?} has none"))?;
        let limit = match whole_number(arguments, "limit")? {
            None => LIMIT_DEFAULT,
            Some(asked) => u32::try_from(asked)
                .ok()
                .filter(|limit| *limit <= LIMIT_MAX)
                .ok_or_else(|| format!("limit must be 1 to {LIMIT_MAX}, not {asked}"))?,
        };
        Ok(Self { fts_query, limit })
    }
}

fn matching_calls(stores: &Stores, chat: &ChatId, request: &SearchRequest) -> Result<Vec<SearchHit>, StoreError> {
    let Some(shared) = stores.existing(chat)? else { return Ok(Vec::new()) };
    let store = lock(&shared);
    store.search(&request.fts_query, request.limit)
}

/// The query's words of 3 or more characters, each quoted as an FTS5 string, all of them required.
fn fts_query(query: &str) -> Option<String> {
    let words: Vec<String> = query
        .split_whitespace()
        .filter(|word| word.chars().count() >= WORD_MIN_CHARS)
        .map(|word| format!("\"{}\"", word.replace('"', "\"\"")))
        .collect();
    (!words.is_empty()).then(|| words.join(" AND "))
}

/// `k7 · <tool> · <description, or the short input's first line> · <short result> · ...<snippet>...`
fn hit_line(hit: &SearchHit) -> String {
    let label = if hit.description.is_empty() {
        shortform::input_first_line(&hit.travelling_input).unwrap_or_else(|| "-".to_owned())
    } else {
        one_line(&hit.description)
    };
    let result = match &hit.result {
        TravellingResult::Short(short) => one_line(short),
        TravellingResult::AsReceived(content) => one_line(&ResultBody::from_content(content).text),
    };
    let snippet: String = one_line(&hit.snippet).chars().take(SNIPPET_MAX_CHARS).collect();
    format!("{} · {} · {label} · {result} · ...{snippet}...", hit.key, hit.tool)
}
