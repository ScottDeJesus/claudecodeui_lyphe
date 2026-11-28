//! File to lines to rows, the one reading rule every verb shares.
//!
//! A file is read whole, or by a window of at most so many bytes at an offset (the live tail's read),
//! never mapped (no mmap: a transcript being appended to must not change under a borrow), into a
//! buffer its thread reuses (one past 4 MiB is freed after its read). A line ends at a newline; surrounding ASCII whitespace, a
//! trailing carriage return included, is dropped; a blank line is skipped; bytes that are not
//! UTF-8 are decoded lossily; a line that does not parse is skipped.

use std::borrow::Cow;
use std::cell::RefCell;
use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom};
use std::path::Path;

use serde::Deserialize;
use serde_json::Value;

thread_local! {
    static FILE_BUFFER: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

/// The largest buffer a thread keeps for its next file: 4 MiB.
const MAX_KEPT_BUFFER_BYTES: usize = 4 * 1024 * 1024;

/// Reads `path` whole into this thread's reusable buffer and hands its bytes to `read`.
pub fn with_file_bytes<T>(path: &Path, read: impl FnOnce(&[u8]) -> T) -> io::Result<T> {
    with_thread_buffer(|buffer| File::open(path).and_then(|mut file| file.read_to_end(buffer)).map(|_bytes_read| ()), read)
}

/// Reads at most `length` bytes of `path` from byte `offset` into this thread's reusable buffer and
/// hands them to `read`: fewer when the file ends first, none when it ends before `offset`.
pub fn with_file_window<T>(path: &Path, offset: u64, length: u64, read: impl FnOnce(&[u8]) -> T) -> io::Result<T> {
    let fill = |buffer: &mut Vec<u8>| -> io::Result<()> {
        let mut file = File::open(path)?;
        file.seek(SeekFrom::Start(offset))?;
        file.take(length).read_to_end(buffer)?;
        Ok(())
    };
    with_thread_buffer(fill, read)
}

/// Fills this thread's reusable buffer with `fill` and hands its bytes to `read`.
///
/// The buffer leaves its slot for the call and goes back after it while its capacity is
/// MAX_KEPT_BUFFER_BYTES or less, so a nested read on the same
/// thread (rayon may run another file's task here while this one waits) starts a fresh buffer
/// instead of panicking on a second borrow.
fn with_thread_buffer<T>(fill: impl FnOnce(&mut Vec<u8>) -> io::Result<()>, read: impl FnOnce(&[u8]) -> T) -> io::Result<T> {
    let mut buffer = FILE_BUFFER.with(|slot| std::mem::take(&mut *slot.borrow_mut()));
    buffer.clear();
    let answer = fill(&mut buffer).map(|()| read(&buffer));
    // One large file must not stay resident: a serve process would otherwise hold each thread's
    // largest file for its whole life.
    if buffer.capacity() <= MAX_KEPT_BUFFER_BYTES {
        FILE_BUFFER.with(|slot| *slot.borrow_mut() = buffer);
    }
    answer
}

/// The file's non-blank lines, trimmed and decoded, in file order.
pub fn lines(bytes: &[u8]) -> impl Iterator<Item = Cow<'_, str>> {
    let mut start = 0;
    let line_ends = memchr::memchr_iter(b'\n', bytes).chain(std::iter::once(bytes.len()));
    line_ends.filter_map(move |end| {
        let line = bytes[start..end].trim_ascii();
        start = end + 1;
        if line.is_empty() {
            None
        } else {
            Some(String::from_utf8_lossy(line))
        }
    })
}

/// A parsed row: the typed shape, borrowing from its line and skipping unknown fields, or, for a
/// row that shape refuses (a field of an unexpected type), the plain value, read by the same rules.
pub enum Row<Typed> {
    Typed(Typed),
    Loose(Value),
}

/// Parses one line; `None` for a line that is not JSON at all.
pub fn parse_row<'line, Typed: Deserialize<'line>>(line: &'line str) -> Option<Row<Typed>> {
    if let Ok(typed) = serde_json::from_str::<Typed>(line) {
        return Some(Row::Typed(typed));
    }
    serde_json::from_str::<Value>(line).ok().map(Row::Loose)
}
