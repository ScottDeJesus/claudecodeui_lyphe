//! One SQLite file per chat under the store directory, and the in-memory record of its calls that the swap reads.
//! The directory is mode 700 and each file mode 600 in WAL mode; SQLite gives the -wal and -shm files the mode of the
//! database file. A chat's store is deleted by unlinking its three named files, never a directory. The lean tools'
//! two reads live in the child module reads (src/store/reads.rs), so every SQL statement keeps this one owner.

use std::collections::HashMap;
use std::fmt;
use std::fs::{self, OpenOptions, Permissions};
use std::io;
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use rusqlite::{params, Connection};
use serde_json::Value;

mod reads;

pub use reads::{SearchHit, StoredCall, TravellingResult};

const STORE_DIR_MODE: u32 = 0o700;
const STORE_FILE_MODE: u32 = 0o600;
const CHAT_ID_MAX_CHARS: usize = 128;
const STORE_FILE_SUFFIXES: [&str; 3] = [".sqlite", ".sqlite-wal", ".sqlite-shm"];
/// The lean tools' own calls are recorded but never indexed, so a search never answers with a copy of a fetch.
const UNINDEXED_TOOLS: [&str; 2] = ["mcp__lean__fetch", "mcp__lean__search"];

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS calls (
    key TEXT PRIMARY KEY,
    tool_use_id TEXT NOT NULL UNIQUE,
    input_hash TEXT NOT NULL,
    tool TEXT NOT NULL,
    input_json TEXT NOT NULL,
    result_json TEXT NOT NULL,
    is_error INTEGER NOT NULL,
    short_input_json TEXT,
    short_result TEXT,
    created_at TEXT NOT NULL
);
CREATE VIRTUAL TABLE IF NOT EXISTS calls_fts
    USING fts5(key UNINDEXED, tool, description, input_text, result_text, tokenize='trigram');
INSERT OR IGNORE INTO meta (k, v) VALUES ('schema', '1'), ('next_key', '1');
";

/// A chat id that matched ^[A-Za-z0-9_-]{1,128}$: the only thing a store path is ever built from.
#[derive(Clone)]
pub struct ChatId(String);

impl ChatId {
    pub fn parse(raw: &str) -> Option<Self> {
        let is_id_char = |c: char| c.is_ascii_alphanumeric() || c == '_' || c == '-';
        let fits = !raw.is_empty() && raw.len() <= CHAT_ID_MAX_CHARS && raw.chars().all(is_id_char);
        fits.then(|| Self(raw.to_owned()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// What the swap needs of a recorded call.
pub struct RecordedCall {
    pub input_hash: String,
    pub short_input: Option<Value>,
    pub short_result: Option<String>,
}

/// A finished call the record does not hold yet, as the compaction found it.
pub struct NewCall {
    pub tool_use_id: String,
    pub input_hash: String,
    pub tool: String,
    pub input: Value,
    pub result_content: Value,
    pub is_error: bool,
}

/// What the rules make of a call once its key is known: its two short forms and the text search reads.
pub struct CallForms {
    pub short_input: Option<Value>,
    pub short_result: Option<String>,
    pub description: Option<String>,
    pub input_text: String,
    pub result_text: String,
}

#[derive(Debug)]
pub enum StoreError {
    Io(io::Error),
    Sqlite(rusqlite::Error),
    Json(serde_json::Error),
    Corrupt(&'static str),
}

impl fmt::Display for StoreError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Io(error) => write!(formatter, "store file: {error}"),
            Self::Sqlite(error) => write!(formatter, "sqlite: {error}"),
            Self::Json(error) => write!(formatter, "json: {error}"),
            Self::Corrupt(what) => write!(formatter, "store corrupt: {what}"),
        }
    }
}

impl From<io::Error> for StoreError {
    fn from(error: io::Error) -> Self {
        Self::Io(error)
    }
}

impl From<rusqlite::Error> for StoreError {
    fn from(error: rusqlite::Error) -> Self {
        Self::Sqlite(error)
    }
}

/// One chat's open store. A store closed by a delete holds no connection and records nothing more.
pub struct ChatStore {
    connection: Option<Connection>,
    record: HashMap<String, RecordedCall>,
}

impl ChatStore {
    fn open(path: &Path) -> Result<Self, StoreError> {
        create_private_file(path)?;
        let connection = Connection::open(path)?;
        let journal_mode: String = connection.query_row("PRAGMA journal_mode=WAL", [], |row| row.get(0))?;
        if !journal_mode.eq_ignore_ascii_case("wal") {
            return Err(StoreError::Corrupt("the file refused WAL mode"));
        }
        connection.execute_batch(SCHEMA)?;
        let record = load_record(&connection)?;
        Ok(Self { connection: Some(connection), record })
    }

    pub fn is_open(&self) -> bool {
        self.connection.is_some()
    }

    pub fn recorded(&self, tool_use_id: &str) -> Option<&RecordedCall> {
        self.record.get(tool_use_id)
    }

    /// Records the calls in one transaction, keys k1, k2 ... taken from meta.next_key and never reused. The in-memory
    /// record learns them only once the transaction has committed.
    pub fn record_calls(&mut self, calls: &[NewCall], forms_for: impl Fn(&str, &NewCall) -> CallForms) -> Result<usize, StoreError> {
        let Some(connection) = self.connection.as_mut() else { return Ok(0) };
        if calls.is_empty() {
            return Ok(0);
        }
        let transaction = connection.transaction()?;
        let stored_next: String = transaction.query_row("SELECT v FROM meta WHERE k = 'next_key'", [], |row| row.get(0))?;
        let mut next_key: u64 = stored_next.parse().map_err(|_| StoreError::Corrupt("meta.next_key is not a number"))?;
        let mut learned = Vec::with_capacity(calls.len());
        for call in calls {
            let key = format!("k{next_key}");
            next_key += 1;
            let forms = forms_for(&key, call);
            transaction.execute(
                "INSERT INTO calls (key, tool_use_id, input_hash, tool, input_json, result_json, is_error,
                    short_input_json, short_result, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))",
                params![
                    key,
                    call.tool_use_id,
                    call.input_hash,
                    call.tool,
                    call.input.to_string(),
                    call.result_content.to_string(),
                    call.is_error,
                    forms.short_input.as_ref().map(Value::to_string),
                    forms.short_result,
                ],
            )?;
            if !UNINDEXED_TOOLS.contains(&call.tool.as_str()) {
                transaction.execute(
                    "INSERT INTO calls_fts (key, tool, description, input_text, result_text) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![key, call.tool, forms.description.as_deref().unwrap_or(""), forms.input_text, forms.result_text],
                )?;
            }
            let recorded = RecordedCall { input_hash: call.input_hash.clone(), short_input: forms.short_input, short_result: forms.short_result };
            learned.push((call.tool_use_id.clone(), recorded));
        }
        transaction.execute("UPDATE meta SET v = ?1 WHERE k = 'next_key'", params![next_key.to_string()])?;
        transaction.commit()?;
        let count = learned.len();
        self.record.extend(learned);
        Ok(count)
    }

    fn close(&mut self) {
        self.connection = None;
        self.record.clear();
    }
}

/// Every chat's store, opened on its first messages request and kept open until the chat is deleted.
pub struct Stores {
    dir: PathBuf,
    chats: Mutex<HashMap<String, Arc<Mutex<ChatStore>>>>,
}

impl Stores {
    pub fn open_dir(dir: PathBuf) -> io::Result<Self> {
        fs::create_dir_all(&dir)?;
        fs::set_permissions(&dir, Permissions::from_mode(STORE_DIR_MODE))?;
        Ok(Self { dir, chats: Mutex::new(HashMap::new()) })
    }

    pub fn chat(&self, chat: &ChatId) -> Result<Arc<Mutex<ChatStore>>, StoreError> {
        let mut chats = lock(&self.chats);
        if let Some(store) = chats.get(chat.as_str()) {
            return Ok(Arc::clone(store));
        }
        let store = Arc::new(Mutex::new(ChatStore::open(&self.file(chat, STORE_FILE_SUFFIXES[0]))?));
        chats.insert(chat.as_str().to_owned(), Arc::clone(&store));
        Ok(store)
    }

    /// Closes the chat's store and unlinks its three files. The map stays locked throughout, so a request that comes
    /// in meanwhile opens a fresh store only after the old files are gone.
    pub fn delete(&self, chat: &ChatId) -> io::Result<()> {
        let mut chats = lock(&self.chats);
        if let Some(store) = chats.remove(chat.as_str()) {
            lock(&store).close();
        }
        for suffix in STORE_FILE_SUFFIXES {
            match fs::remove_file(self.file(chat, suffix)) {
                Err(error) if error.kind() != io::ErrorKind::NotFound => return Err(error),
                _ => {}
            }
        }
        Ok(())
    }

    fn file(&self, chat: &ChatId, suffix: &str) -> PathBuf {
        self.dir.join(format!("{}{suffix}", chat.as_str()))
    }
}

/// The service is built with panic = "abort", so a poisoned lock cannot outlive the panic that poisoned it.
pub fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

fn create_private_file(path: &Path) -> io::Result<()> {
    OpenOptions::new().create(true).append(true).mode(STORE_FILE_MODE).open(path)?;
    fs::set_permissions(path, Permissions::from_mode(STORE_FILE_MODE))
}

fn load_record(connection: &Connection) -> Result<HashMap<String, RecordedCall>, StoreError> {
    let mut statement = connection.prepare("SELECT tool_use_id, input_hash, short_input_json, short_result FROM calls")?;
    let rows = statement.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?, row.get::<_, Option<String>>(2)?, row.get::<_, Option<String>>(3)?))
    })?;
    let mut record = HashMap::new();
    for row in rows {
        let (tool_use_id, input_hash, short_input_json, short_result) = row?;
        let short_input = short_input_json.map(|json| serde_json::from_str(&json)).transpose().map_err(StoreError::Json)?;
        record.insert(tool_use_id, RecordedCall { input_hash, short_input, short_result });
    }
    Ok(record)
}
