//! `transcript-engine tail`: the live tail's windowed read, for
//! server/modules/universe/universe-transcript-tail.ts through the door's `tailTranscript`.
//!
//! The job (stdin for a one-shot run, the request's job over serve) is
//! `{"file":"/abs/x.jsonl","offset":<byte>,"size":<byte>,"window":<bytes>}`. One record:
//! `{"next":<byte>,"calls":[{"name":…,"input":…},…],"skipped":<bool>}`, or `{"error":"<reason>"}` for a
//! file that cannot be read. At most `window` bytes are read at `offset`, never past `size`. The
//! complete lines are the bytes up to the last newline, and `next` is the byte after it. A read with no
//! newline that stopped short of `size` is one record longer than the window: it is walked past a
//! window at a time, keeping nothing, to the byte after the next newline (or `size`, or the file's end
//! when it ends sooner), with `skipped` true. A read with no newline that reached `size`, or that came
//! back short because the file ends before `size`, is a half-flushed line: `next` is `offset`, so the
//! line is read whole once the rest of it lands. `calls`, in line then block order: each `tool_use`
//! block with a string `name` in the `message.content` array of a line that is an object and not a
//! turn lookalike; `input` is absent when the block has none. A path that is not absolute, or a
//! window of 0, refuses the job (exit 2).

use std::io::{self, Write};
use std::path::Path;

use serde::Deserialize;
use serde_json::{json, Map, Value};

use crate::lines::{lines, with_file_window};
use crate::search::is_claude_turn_lookalike;
use crate::VerbError;

const JOB_SHAPE: &str = r#"{"file","offset","size","window"}"#;

#[derive(Deserialize)]
struct TailJob {
    file: String,
    offset: u64,
    size: u64,
    window: u64,
}

/// What one window held: the tool calls of its complete lines, or no newline at all.
enum Window {
    Lines { next: u64, calls: Vec<Value> },
    NoLineBreak { bytes_read: u64 },
}

pub fn run(args: &[String], job: Option<&str>, out: &mut dyn Write) -> Result<(), VerbError> {
    if !args.is_empty() {
        return Err(VerbError::Job("tail takes no arguments: its job is JSON".into()));
    }
    let job = read_job(job)?;
    let record = match read_window(&job) {
        Ok(record) => record,
        Err(error) => json!({ "error": error.to_string() }),
    };
    serde_json::to_writer(&mut *out, &record).map_err(io::Error::from)?;
    out.write_all(b"\n")?;
    Ok(())
}

fn read_job(job: Option<&str>) -> Result<TailJob, VerbError> {
    let text = job.ok_or_else(|| VerbError::Job(format!("tail needs its job, {JOB_SHAPE}")))?;
    let job: TailJob = serde_json::from_str(text)
        .map_err(|error| VerbError::Job(format!("the tail job is not {JOB_SHAPE}: {error}")))?;
    if !Path::new(&job.file).is_absolute() {
        return Err(VerbError::Job(format!("tail needs an absolute path, not {:?}", job.file)));
    }
    if job.window == 0 {
        return Err(VerbError::Job("tail needs a window of at least one byte".into()));
    }
    Ok(job)
}

fn read_window(job: &TailJob) -> io::Result<Value> {
    let path = Path::new(&job.file);
    let length = job.size.saturating_sub(job.offset).min(job.window);
    let window = with_file_window(path, job.offset, length, |bytes| match memchr::memrchr(b'\n', bytes) {
        Some(last_break) => Window::Lines { next: job.offset + last_break as u64 + 1, calls: tool_calls(&bytes[..last_break]) },
        None => Window::NoLineBreak { bytes_read: bytes.len() as u64 },
    })?;
    let record = match window {
        Window::Lines { next, calls } => answer(next, calls, false),
        // Only a full window with no newline is a record longer than the window; a short read means the
        // file ends before the size the feed reported (truncated or rewritten since), so it waits like a half line.
        Window::NoLineBreak { bytes_read } if bytes_read == length && job.offset + bytes_read < job.size => {
            answer(next_line_start(path, job.offset + bytes_read, job)?, Vec::new(), true)
        }
        // The file ends inside a line still being written, or before `size`: it waits whole for the write that completes it.
        Window::NoLineBreak { .. } => answer(job.offset, Vec::new(), false),
    };
    Ok(record)
}

fn answer(next: u64, calls: Vec<Value>, skipped: bool) -> Value {
    json!({ "next": next, "calls": calls, "skipped": skipped })
}

/// The byte after the first newline at or past `from`, or `size` when there is none. The oversized
/// record is read a window at a time and dropped: carrying it is the unbounded allocation the window
/// exists to prevent.
fn next_line_start(path: &Path, from: u64, job: &TailJob) -> io::Result<u64> {
    let mut position = from;
    while position < job.size {
        let length = (job.size - position).min(job.window);
        let (line_break, bytes_read) =
            with_file_window(path, position, length, |bytes| (memchr::memchr(b'\n', bytes), bytes.len() as u64))?;
        if let Some(line_break) = line_break {
            return Ok(position + line_break as u64 + 1);
        }
        if bytes_read == 0 {
            // The file ends before `size`: resume at its end, never at a byte it does not hold.
            return Ok(position);
        }
        position += bytes_read;
    }
    Ok(job.size)
}

/// Every tool call of the complete lines, in line then block order.
fn tool_calls(complete_lines: &[u8]) -> Vec<Value> {
    let mut calls = Vec::new();
    for line in lines(complete_lines) {
        let Ok(Value::Object(row)) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        if let Some(content) = turn_content(&row) {
            calls.extend(content.iter().filter_map(tool_call_of));
        }
    }
    calls
}

/// The `message.content` array of a row that is not a turn lookalike. A lookalike (api-request-blob)
/// replays tool calls the transcript already holds, and each would pulse its star a second time.
fn turn_content(row: &Map<String, Value>) -> Option<&Vec<Value>> {
    let message = row.get("message");
    let role = message.and_then(|message| message.get("role")).and_then(Value::as_str);
    let kind = row.get("type").and_then(Value::as_str);
    if is_claude_turn_lookalike(role, kind) {
        return None;
    }
    message?.get("content")?.as_array()
}

fn tool_call_of(block: &Value) -> Option<Value> {
    let block = block.as_object()?;
    if block.get("type").and_then(Value::as_str) != Some("tool_use") {
        return None;
    }
    let name = block.get("name")?.as_str()?;
    let mut call = Map::new();
    call.insert("name".into(), Value::from(name));
    if let Some(input) = block.get("input") {
        call.insert("input".into(), input.clone());
    }
    Some(Value::Object(call))
}
