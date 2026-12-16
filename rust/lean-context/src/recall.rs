//! Reads over a chat's store for the MCP tools: the original behind one key, and the keys whose text holds a query.

use rusqlite::OptionalExtension;

use crate::store::{Store, StoreError};

/// A query shorter than this is under the trigram index's reach and is answered by a substring scan.
const MIN_INDEXED_QUERY_CHARS: usize = 3;

const HIT_SELECT: &str = "SELECT fts.key, fts.tool, fts.description, fts.result_text, calls.input_json, COALESCE(calls.is_error, 0)
  FROM fts LEFT JOIN calls ON calls.key = fts.key";
const INDEXED_ORDER: &str = " WHERE fts MATCH ?1 ORDER BY rank LIMIT ?2";
const SCAN_ORDER: &str = " WHERE instr(lower(fts.tool || char(10) || fts.description || char(10) || fts.input_text || char(10) || fts.result_text), lower(?1)) > 0
  ORDER BY CAST(substr(fts.key, 2) AS INTEGER) LIMIT ?2";

pub struct CallEntry {
    pub tool: String,
    /// The bytes as received.
    pub input_json: String,
    /// The `content` value as received.
    pub result_json: Option<String>,
}

pub struct ReportEntry {
    pub summary: String,
    pub report: String,
}

pub enum Entry {
    Call(CallEntry),
    Report(ReportEntry),
}

/// A key whose text holds the query. A report has no input.
pub struct Hit {
    pub key: String,
    pub tool: String,
    pub description: String,
    pub result_text: String,
    pub input_json: Option<String>,
    pub is_error: bool,
}

impl Store {
    pub fn entry(&self, key: &str) -> Result<Option<Entry>, StoreError> {
        self.with(|connection| {
            let call = connection
                .prepare_cached("SELECT tool, input_json, result_json FROM calls WHERE key = ?1")?
                .query_row([key], |row| {
                    Ok(Entry::Call(CallEntry { tool: row.get(0)?, input_json: row.get(1)?, result_json: row.get(2)? }))
                })
                .optional()?;
            if call.is_some() {
                return Ok(call);
            }
            connection
                .prepare_cached("SELECT summary, report FROM notices WHERE key = ?1")?
                .query_row([key], |row| Ok(Entry::Report(ReportEntry { summary: row.get(0)?, report: row.get(1)? })))
                .optional()
        })
    }

    /// Best match first for a query of three characters or more; key order for a shorter one.
    pub fn search(&self, query: &str, limit: usize) -> Result<Vec<Hit>, StoreError> {
        let is_indexed = query.chars().count() >= MIN_INDEXED_QUERY_CHARS;
        let (sql, needle) = if is_indexed {
            // A phrase, so the query is matched as the text it is and no FTS operator in it is read.
            (format!("{HIT_SELECT}{INDEXED_ORDER}"), format!("\"{}\"", query.replace('"', "\"\"")))
        } else {
            (format!("{HIT_SELECT}{SCAN_ORDER}"), query.to_owned())
        };
        let limit = i64::try_from(limit).unwrap_or(i64::MAX);
        self.with(|connection| {
            let mut statement = connection.prepare(&sql)?;
            let rows = statement.query_map(rusqlite::params![needle, limit], |row| {
                Ok(Hit {
                    key: row.get(0)?,
                    tool: row.get(1)?,
                    description: row.get(2)?,
                    result_text: row.get(3)?,
                    input_json: row.get(4)?,
                    is_error: row.get::<_, i64>(5)? != 0,
                })
            })?;
            rows.collect()
        })
    }
}