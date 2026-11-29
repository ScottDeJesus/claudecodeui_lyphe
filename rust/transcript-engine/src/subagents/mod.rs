//! `transcript-engine subagents`: each subagent transcript's timeline and the facts its card is drawn from.
//!
//! The job (stdin for a one-shot run, the request's job over serve) is
//! `{"files":["/abs/agent-a.jsonl", …],"window":{"from":"start"|"end","count":n}}`. One record per file, in
//! input order: `{"i":0,"activity":[…],"total":n,"models":[…],"usages":[{"id","usage"},…],"stopReason":…,
//! "lastRecordAt":…,"interrupted":…,"failed":…,"mtimeMs":…}`, or `{"i":0,"error":"<reason>"}` for a file that
//! cannot be read. `activity` is the window's steps, cut after every tool result was attached; `total`
//! counts them all. Its reader is `readClaudeSubagentTranscripts` in
//! `server/modules/providers/list/claude/claude-sessions.provider.ts`, through the door's
//! `readSubagentTranscripts`, which turns the models, usages and stop reason into the card's terms.
//! A path that is not absolute refuses the whole job (exit 2).
//!
//! `fields.rs` holds the row's shapes and the JavaScript readings of a raw value; `transcript.rs` walks the
//! rows and writes the record. What a record hands on as written (a tool's input, a usage, a text, a
//! timestamp) is copied from the line as raw JSON, never re-serialized: serde_json's map would sort an
//! object's keys.

mod fields;
mod transcript;

use std::io::Write;
use std::path::Path;
use std::time::UNIX_EPOCH;

use rayon::prelude::*;
use serde::Deserialize;

use crate::lines::{lines, parse_row, with_file_bytes, Row};
use crate::VerbError;
use fields::RowFields;
use transcript::Transcript;

#[derive(Deserialize)]
struct SubagentsJob {
    files: Vec<String>,
    window: Window,
}

#[derive(Deserialize, Clone, Copy)]
struct Window {
    from: WindowEnd,
    count: usize,
}

#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
enum WindowEnd {
    Start,
    End,
}

pub fn run(args: &[String], job: Option<&str>, out: &mut dyn Write) -> Result<(), VerbError> {
    if !args.is_empty() {
        return Err(VerbError::Job("subagents takes no arguments: its job is JSON".into()));
    }
    let job = read_job(job)?;
    let window = job.window;
    // Every file is read before the first record is written: a record holds only its window's steps,
    // and collect keeps the input's order.
    let records: Vec<String> = job
        .files
        .par_iter()
        .enumerate()
        .map(|(index, path)| record_of_file(index, Path::new(path), window))
        .collect();
    for record in records {
        out.write_all(record.as_bytes())?;
        out.write_all(b"\n")?;
    }
    Ok(())
}

fn read_job(job: Option<&str>) -> Result<SubagentsJob, VerbError> {
    let text = job.ok_or_else(|| VerbError::Job("subagents needs its job, {\"files\":[…],\"window\":{…}}".into()))?;
    let job: SubagentsJob = serde_json::from_str(text).map_err(|error| {
        VerbError::Job(format!("the subagents job is not {{\"files\":[…],\"window\":{{\"from\",\"count\"}}}}: {error}"))
    })?;
    if let Some(relative) = job.files.iter().find(|path| !Path::new(path).is_absolute()) {
        return Err(VerbError::Job(format!("subagents needs absolute paths, not {relative:?}")));
    }
    Ok(job)
}

fn record_of_file(index: usize, path: &Path, window: Window) -> String {
    match with_file_bytes(path, read_transcript) {
        // The time is read after the bytes, so it is never older than what was read.
        Ok(transcript) => transcript.into_record(index, window, modified_ms(path)),
        Err(error) => {
            let reason = format!("{} could not be read: {error}", path.display());
            serde_json::json!({ "i": index, "error": reason }).to_string()
        }
    }
}

fn modified_ms(path: &Path) -> Option<f64> {
    let modified = std::fs::metadata(path).and_then(|metadata| metadata.modified()).ok()?;
    Some(modified.duration_since(UNIX_EPOCH).ok()?.as_secs_f64() * 1000.0)
}

fn read_transcript(bytes: &[u8]) -> Transcript {
    let mut transcript = Transcript::default();
    for line in lines(bytes) {
        // An array line would fill the typed shape by position; only an object is a row.
        if !line.starts_with('{') {
            continue;
        }
        match parse_row::<RowFields<'_>>(&line) {
            Some(Row::Typed(row)) => transcript.read_row(&row),
            // Only a line the typed read refuses lands here (a repeated key); written again, it reads typed.
            Some(Row::Loose(value)) => {
                let text = value.to_string();
                if let Some(Row::Typed(row)) = parse_row::<RowFields<'_>>(&text) {
                    transcript.read_row(&row);
                }
            }
            None => {}
        }
    }
    transcript
}
