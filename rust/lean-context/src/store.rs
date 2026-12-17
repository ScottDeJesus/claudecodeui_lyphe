//! One SQLite file per chat: the calls and notices kept, the thinking tokens seen, and their full-text index.

use std::fmt;
use std::fs::OpenOptions;
use std::os::unix::fs::OpenOptionsExt;
use std::path::Path;
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection, OptionalExtension, Transaction, TransactionBehavior};

const STORE_FILE_MODE: u32 = 0o600;
const BUSY_TIMEOUT: Duration = Duration::from_secs(5);

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v);
INSERT OR IGNORE INTO meta (k, v) VALUES ('next_key', 1);
CREATE TABLE IF NOT EXISTS calls (
  key TEXT PRIMARY KEY, tool_use_id TEXT NOT NULL UNIQUE, input_hash TEXT NOT NULL, tool TEXT NOT NULL,
  input_json TEXT NOT NULL, result_json TEXT, is_error INTEGER NOT NULL,
  short_input_json TEXT, short_result TEXT, freed_chars INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS notices (
  key TEXT PRIMARY KEY, text_hash TEXT NOT NULL UNIQUE, summary TEXT NOT NULL, report TEXT NOT NULL,
  short_report TEXT NOT NULL, freed_chars INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS thinking (sig_hash TEXT PRIMARY KEY, tokens INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE VIRTUAL TABLE IF NOT EXISTS fts USING fts5(key UNINDEXED, tool, description, input_text, result_text, tokenize = 'trigram');
";

#[derive(Debug)]
pub enum StoreError {
    Sqlite(rusqlite::Error),
    Io(std::io::Error),
    Closed,
}

impl fmt::Display for StoreError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            StoreError::Sqlite(error) => write!(formatter, "sqlite: {error}"),
            StoreError::Io(error) => write!(formatter, "io: {error}"),
            StoreError::Closed => write!(formatter, "the store was closed"),
        }
    }
}

impl From<rusqlite::Error> for StoreError {
    fn from(error: rusqlite::Error) -> StoreError {
        StoreError::Sqlite(error)
    }
}

impl From<std::io::Error> for StoreError {
    fn from(error: std::io::Error) -> StoreError {
        StoreError::Io(error)
    }
}

/// What a swap needs from a call's row.
pub struct CallForm {
    pub input_hash: String,
    pub short_input_json: Option<String>,
    pub short_result: Option<String>,
}

/// A call to keep. `input_json` and `result_json` are the bytes as received.
pub struct CallRow {
    pub tool: String,
    pub input_hash: String,
    pub input_json: String,
    pub result_json: Option<String>,
    pub is_error: bool,
    pub short_input_json: Option<String>,
    pub short_result: Option<String>,
    pub freed_chars: usize,
    pub description: String,
    pub input_text: String,
    pub result_text: String,
}

pub struct NoticeRow {
    pub summary: String,
    pub report: String,
    pub short_report: String,
    pub freed_chars: usize,
}

pub struct StoreStats {
    pub keys: u64,
    pub freed_chars: u64,
}

pub struct Store {
    connection: Mutex<Option<Connection>>,
}

impl Store {
    pub fn open(path: &Path) -> Result<Store, StoreError> {
        // The database file is made first, 0600, so SQLite gives its -wal and -shm the same mode.
        OpenOptions::new().create(true).append(true).mode(STORE_FILE_MODE).open(path)?;
        let connection = Connection::open(path)?;
        connection.busy_timeout(BUSY_TIMEOUT)?;
        connection.query_row("PRAGMA journal_mode = WAL", [], |row| row.get::<_, String>(0))?;
        connection.pragma_update(None, "synchronous", "NORMAL")?;
        connection.execute_batch(SCHEMA)?;
        Ok(Store { connection: Mutex::new(Some(connection)) })
    }

    /// Waits for the work in flight, then closes the connection; later calls answer `Closed`.
    pub fn close(&self) {
        self.connection.lock().unwrap_or_else(PoisonError::into_inner).take();
    }

    pub fn has_call(&self, tool_use_id: &str) -> Result<bool, StoreError> {
        self.with(|connection| {
            connection.query_row("SELECT EXISTS(SELECT 1 FROM calls WHERE tool_use_id = ?1)", [tool_use_id], |row| row.get(0))
        })
    }

    pub fn call_form(&self, tool_use_id: &str) -> Result<Option<CallForm>, StoreError> {
        self.with(|connection| {
            connection
                .prepare_cached("SELECT input_hash, short_input_json, short_result FROM calls WHERE tool_use_id = ?1")?
                .query_row([tool_use_id], |row| {
                    Ok(CallForm { input_hash: row.get(0)?, short_input_json: row.get(1)?, short_result: row.get(2)? })
                })
                .optional()
        })
    }

    pub fn has_notice(&self, text_hash: &str) -> Result<bool, StoreError> {
        self.with(|connection| {
            connection.query_row("SELECT EXISTS(SELECT 1 FROM notices WHERE text_hash = ?1)", [text_hash], |row| row.get(0))
        })
    }

    pub fn short_report(&self, text_hash: &str) -> Result<Option<String>, StoreError> {
        self.with(|connection| {
            connection
                .prepare_cached("SELECT short_report FROM notices WHERE text_hash = ?1")?
                .query_row([text_hash], |row| row.get(0))
                .optional()
        })
    }

    /// Takes the next key and inserts the call's row in one transaction, `build` making the row from the key.
    /// A row that already exists for the id wins: nothing is taken and `None` comes back.
    pub fn insert_call(&self, tool_use_id: &str, build: impl FnOnce(&str) -> CallRow) -> Result<Option<String>, StoreError> {
        self.with(|connection| {
            let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
            let exists: bool = transaction
                .query_row("SELECT EXISTS(SELECT 1 FROM calls WHERE tool_use_id = ?1)", [tool_use_id], |row| row.get(0))?;
            if exists {
                return Ok(None);
            }
            let key = take_key(&transaction)?;
            let row = build(&key);
            transaction.execute(
                "INSERT INTO calls (key, tool_use_id, input_hash, tool, input_json, result_json, is_error,
                   short_input_json, short_result, freed_chars, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
                params![
                    key, tool_use_id, row.input_hash, row.tool, row.input_json, row.result_json, row.is_error,
                    row.short_input_json, row.short_result, row.freed_chars as i64, now_seconds()
                ],
            )?;
            index(&transaction, &key, &row.tool, &row.description, &row.input_text, &row.result_text)?;
            transaction.commit()?;
            Ok(Some(key))
        })
    }

    /// The notice twin of `insert_call`, keyed by the hash of the block's text.
    pub fn insert_notice(&self, text_hash: &str, build: impl FnOnce(&str) -> NoticeRow) -> Result<Option<String>, StoreError> {
        self.with(|connection| {
            let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
            let exists: bool = transaction
                .query_row("SELECT EXISTS(SELECT 1 FROM notices WHERE text_hash = ?1)", [text_hash], |row| row.get(0))?;
            if exists {
                return Ok(None);
            }
            let key = take_key(&transaction)?;
            let row = build(&key);
            transaction.execute(
                "INSERT INTO notices (key, text_hash, summary, report, short_report, freed_chars, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![key, text_hash, row.summary, row.report, row.short_report, row.freed_chars as i64, now_seconds()],
            )?;
            index(&transaction, &key, "agent report", &row.summary, "", &row.report)?;
            transaction.commit()?;
            Ok(Some(key))
        })
    }

    pub fn thinking_tokens(&self, sig_hash: &str) -> Result<Option<u64>, StoreError> {
        let tokens: Option<i64> = self.with(|connection| {
            connection
                .prepare_cached("SELECT tokens FROM thinking WHERE sig_hash = ?1")?
                .query_row([sig_hash], |row| row.get(0))
                .optional()
        })?;
        Ok(tokens.map(|tokens| u64::try_from(tokens).unwrap_or(0)))
    }

    pub fn record_thinking(&self, blocks: &[(String, u64)]) -> Result<(), StoreError> {
        self.with(|connection| {
            let transaction = connection.transaction()?;
            for (sig_hash, tokens) in blocks {
                transaction.execute(
                    "INSERT OR IGNORE INTO thinking (sig_hash, tokens, created_at) VALUES (?1, ?2, ?3)",
                    params![sig_hash, *tokens as i64, now_seconds()],
                )?;
            }
            transaction.commit()
        })
    }

    pub fn stats(&self) -> Result<StoreStats, StoreError> {
        self.with(|connection| {
            connection.query_row(
                "SELECT (SELECT COUNT(*) FROM calls) + (SELECT COUNT(*) FROM notices),
                        (SELECT COALESCE(SUM(freed_chars), 0) FROM calls) + (SELECT COALESCE(SUM(freed_chars), 0) FROM notices)",
                [],
                |row| {
                    let keys: i64 = row.get(0)?;
                    let freed: i64 = row.get(1)?;
                    Ok(StoreStats { keys: u64::try_from(keys).unwrap_or(0), freed_chars: u64::try_from(freed).unwrap_or(0) })
                },
            )
        })
    }

    pub(crate) fn with<R>(&self, work: impl FnOnce(&mut Connection) -> rusqlite::Result<R>) -> Result<R, StoreError> {
        let mut guard = self.connection.lock().unwrap_or_else(PoisonError::into_inner);
        let connection = guard.as_mut().ok_or(StoreError::Closed)?;
        Ok(work(connection)?)
    }
}

fn take_key(transaction: &Transaction<'_>) -> rusqlite::Result<String> {
    let number: i64 = transaction.query_row("SELECT v FROM meta WHERE k = 'next_key'", [], |row| row.get(0))?;
    transaction.execute("UPDATE meta SET v = ?1 WHERE k = 'next_key'", [number + 1])?;
    Ok(format!("k{number}"))
}

fn index(transaction: &Transaction<'_>, key: &str, tool: &str, description: &str, input_text: &str, result_text: &str) -> rusqlite::Result<()> {
    transaction.execute(
        "INSERT INTO fts (key, tool, description, input_text, result_text) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![key, tool, description, input_text, result_text],
    )?;
    Ok(())
}

fn now_seconds() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|elapsed| elapsed.as_secs() as i64).unwrap_or(0)
}