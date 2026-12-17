//! The open stores of a running process, and the chats whose store was deleted.

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use crate::store::{Store, StoreError};

const MAX_CHAT_ID_CHARS: usize = 128;
const STORE_FILE_SUFFIXES: [&str; 3] = [".db", ".db-wal", ".db-shm"];

/// The id in a `/c/{chat}` path, checked against `^[A-Za-z0-9_-]{1,128}$`: the only thing a path is built from.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct ChatId(String);

impl ChatId {
    pub fn parse(text: &str) -> Option<ChatId> {
        let is_valid = !text.is_empty()
            && text.len() <= MAX_CHAT_ID_CHARS
            && text.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-');
        is_valid.then(|| ChatId(text.to_owned()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

pub struct Stores {
    dir: PathBuf,
    state: Mutex<State>,
}

#[derive(Default)]
struct State {
    open: HashMap<ChatId, Arc<Store>>,
    deleted: HashSet<ChatId>,
}

impl Stores {
    pub fn new(dir: PathBuf) -> Stores {
        Stores { dir, state: Mutex::new(State::default()) }
    }

    pub fn is_deleted(&self, chat: &ChatId) -> bool {
        self.lock().deleted.contains(chat)
    }

    /// The chat's store, made when it has none. `None` for a chat deleted since the process started.
    pub fn open(&self, chat: &ChatId) -> Result<Option<Arc<Store>>, StoreError> {
        self.get(chat, true)
    }

    /// The chat's store only when its file already exists; nothing is created.
    pub fn existing(&self, chat: &ChatId) -> Result<Option<Arc<Store>>, StoreError> {
        self.get(chat, false)
    }

    /// Closes the store, removes its three files and keeps the chat out of the stores for the life of the process.
    pub fn delete(&self, chat: &ChatId) -> Result<bool, StoreError> {
        let open = {
            let mut state = self.lock();
            state.deleted.insert(chat.clone());
            state.open.remove(chat)
        };
        if let Some(store) = open {
            store.close();
        }
        self.remove_files(chat)
    }

    fn remove_files(&self, chat: &ChatId) -> Result<bool, StoreError> {
        let mut removed_any = false;
        for suffix in STORE_FILE_SUFFIXES {
            match std::fs::remove_file(self.dir.join(format!("{}{suffix}", chat.as_str()))) {
                Ok(()) => removed_any = true,
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                Err(error) => return Err(StoreError::Io(error)),
            }
        }
        Ok(removed_any)
    }

    fn get(&self, chat: &ChatId, create: bool) -> Result<Option<Arc<Store>>, StoreError> {
        {
            let state = self.lock();
            if state.deleted.contains(chat) {
                return Ok(None);
            }
            if let Some(store) = state.open.get(chat) {
                return Ok(Some(Arc::clone(store)));
            }
        }
        let path = self.dir.join(format!("{}.db", chat.as_str()));
        if !create && !path.exists() {
            return Ok(None);
        }
        // Opened outside the lock: a file another process holds locked makes an open wait for seconds,
        // and no other chat may wait with it.
        let opened = Arc::new(Store::open(&path)?);
        let mut state = self.lock();
        if state.deleted.contains(chat) {
            // The chat was deleted while its file opened: the open may have remade the files.
            drop(state);
            opened.close();
            self.remove_files(chat)?;
            return Ok(None);
        }
        let store = Arc::clone(state.open.entry(chat.clone()).or_insert(opened));
        Ok(Some(store))
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        // A panic ends the process (panic = "abort"), so a poisoned lock cannot be observed; recovering is harmless.
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }
}