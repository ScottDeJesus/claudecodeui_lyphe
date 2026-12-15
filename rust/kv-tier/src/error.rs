//! The one error of the store: an errno for the C ABI and a message for kvt_last_error.

use std::fmt;

#[derive(Debug, Clone)]
pub struct KvtError {
    /// Positive errno value; the C ABI returns its negation.
    pub errno: i32,
    pub message: String,
}

pub type KvtResult<T> = Result<T, KvtError>;

impl KvtError {
    pub fn new(errno: i32, message: impl Into<String>) -> Self {
        KvtError { errno, message: message.into() }
    }

    pub fn invalid(message: impl Into<String>) -> Self {
        KvtError::new(libc::EINVAL, message)
    }

    pub fn from_io(context: &str, err: &std::io::Error) -> Self {
        KvtError::new(err.raw_os_error().unwrap_or(libc::EIO), format!("{context}: {err}"))
    }
}

impl fmt::Display for KvtError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{} (errno {})", self.message, self.errno)
    }
}

impl std::error::Error for KvtError {}
