//! The store's two reads for the lean tools (src/mcp.rs): a recorded call by its key, and a search of the calls' text
//! ranked by bm25. Both reach only a store that exists, so a read never creates one.

use std::sync::{Arc, Mutex};

use rusqlite::{params, OptionalExtension};
use serde_json::Value;

use super::{lock, ChatId, ChatStore, StoreError, Stores, STORE_FILE_SUFFIXES};

/// Best first by bm25. snippet() takes the matching passage of the best column, at most 64 trigram tokens (FTS5's
/// ceiling), with no markers or ellipses: the tool adds its own.
const SEARCH_SQL: &str = "
SELECT calls_fts.key, calls_fts.tool, calls_fts.description,
    coalesce(calls.short_input_json, calls.input_json),
    calls.short_result,
    CASE WHEN calls.short_result IS NULL THEN calls.result_json END,
    snippet(calls_fts, -1, '', '', '', 64)
FROM calls_fts JOIN calls ON calls.key = calls_fts.key
WHERE calls_fts MATCH ?1
ORDER BY bm25(calls_fts)
LIMIT ?2";

/// One row of SEARCH_SQL as SQLite gives it, before its JSON is read.
type HitRow = (String, String, String, String, Option<String>, Option<String>, String);

/// A recorded call as it was received.
pub struct StoredCall {
    pub tool: String,
    pub input: Value,
    pub result_content: Value,
    pub is_error: bool,
}

/// How a call's result travels to the model in later requests.
pub enum TravellingResult {
    Short(String),
    /// The result was short and held no image, so it travels as it was received.
    AsReceived(Value),
}

/// One call a search found.
pub struct SearchHit {
    pub key: String,
    pub tool: String,
    /// The call's usable description; empty when it has none.
    pub description: String,
    /// The input as it travels: the short input when there is one, else the input as received.
    pub travelling_input: Value,
    pub result: TravellingResult,
    pub snippet: String,
}

impl Stores {
    /// The chat's store when it has one, open already or a file on disk; None otherwise. It holds the map's lock as
    /// chat() and delete() do, so a read racing a delete never brings an emptied store back.
    pub fn existing(&self, chat: &ChatId) -> Result<Option<Arc<Mutex<ChatStore>>>, StoreError> {
        let mut chats = lock(&self.chats);
        if let Some(store) = chats.get(chat.as_str()) {
            return Ok(Some(Arc::clone(store)));
        }
        let path = self.file(chat, STORE_FILE_SUFFIXES[0]);
        if !path.try_exists()? {
            return Ok(None);
        }
        let store = Arc::new(Mutex::new(ChatStore::open(&path)?));
        chats.insert(chat.as_str().to_owned(), Arc::clone(&store));
        Ok(Some(store))
    }
}

impl ChatStore {
    /// The call recorded under the key, as it was received; None for a key the store does not hold.
    pub fn call_by_key(&self, key: &str) -> Result<Option<StoredCall>, StoreError> {
        let Some(connection) = self.connection.as_ref() else { return Ok(None) };
        let row = connection
            .query_row("SELECT tool, input_json, result_json, is_error FROM calls WHERE key = ?1", params![key], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?, row.get::<_, String>(2)?, row.get::<_, bool>(3)?))
            })
            .optional()?;
        let Some((tool, input_json, result_json, is_error)) = row else { return Ok(None) };
        Ok(Some(StoredCall { tool, input: parse_json(&input_json)?, result_content: parse_json(&result_json)?, is_error }))
    }

    /// The indexed calls that match an FTS5 query, best first by bm25, at most `limit` of them.
    pub fn search(&self, fts_query: &str, limit: u32) -> Result<Vec<SearchHit>, StoreError> {
        let Some(connection) = self.connection.as_ref() else { return Ok(Vec::new()) };
        let mut statement = connection.prepare(SEARCH_SQL)?;
        let rows = statement.query_map(params![fts_query, limit], |row| -> rusqlite::Result<HitRow> {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?, row.get(6)?))
        })?;
        rows.map(|row| -> Result<SearchHit, StoreError> { search_hit(row?) }).collect()
    }
}

fn search_hit((key, tool, description, input_json, short_result, result_json, snippet): HitRow) -> Result<SearchHit, StoreError> {
    let result = match (short_result, result_json) {
        (Some(short), _) => TravellingResult::Short(short),
        (None, Some(json)) => TravellingResult::AsReceived(parse_json(&json)?),
        (None, None) => return Err(StoreError::Corrupt("a call holds neither a short result nor its result")),
    };
    Ok(SearchHit { key, tool, description, travelling_input: parse_json(&input_json)?, result, snippet })
}

fn parse_json(text: &str) -> Result<Value, StoreError> {
    serde_json::from_str(text).map_err(StoreError::Json)
}
