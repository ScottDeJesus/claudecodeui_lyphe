//! The word a log line carries when a step failed and the bytes as received went out.

use crate::store::StoreError;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Fail {
    /// The body carries a content-encoding the scan cannot read.
    Encoding,
    /// The body is not UTF-8 JSON of the shape the scan reads.
    Parse,
    /// The body is JSON with no `messages` array.
    NoMessages,
    /// The chat's store could not be read or written.
    Store,
    /// The spans to replace overlap or lie outside the body.
    Splice,
    /// The task that did the rewrite ended without an answer.
    Task,
}

impl Fail {
    pub fn word(self) -> &'static str {
        match self {
            Fail::Encoding => "encoding",
            Fail::Parse => "parse",
            Fail::NoMessages => "no_messages",
            Fail::Store => "store",
            Fail::Splice => "splice",
            Fail::Task => "task",
        }
    }
}

impl From<StoreError> for Fail {
    fn from(error: StoreError) -> Fail {
        // The log line has room for one word; the cause goes to stderr, which names no body text.
        eprintln!("lean-context: store error: {error}");
        Fail::Store
    }
}