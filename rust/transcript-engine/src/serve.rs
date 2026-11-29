//! `transcript-engine serve`: the resident the door keeps (server/modules/transcript-engine/engine-resident.ts).
//!
//! It writes one header line and flushes it,
//! `{"engine":"transcript-engine","protocol":1,"verb":"serve","version":"<crate version>","verbs":[…]}`,
//! where `verbs` lists what it answers here. Each stdin line is one request,
//! `{"id":<whole number>,"verb":"…","args":[…],"job":<object or null>}`, answered one at a time in
//! arrival order: the verb's records, exactly what its one-shot run writes after its header, then one
//! control line, a JSON array so it can never be read as a record: `["done",id]` or
//! `["refused",id,2|3,"reason"]`. 2: the request or its job could not be read, a verb not in `verbs`
//! included; 3: the one file the verb reads could not be read. Every control line is flushed. stdin
//! closing ends it with exit 0; a panic ends the process, and nothing catches it.

use std::io::{self, BufRead, Write};

use serde::Deserialize;
use serde_json::value::RawValue;
use serde_json::Value;

use crate::{verb_named, VerbError, ENGINE, EXIT_FILE_UNREADABLE, EXIT_JOB_UNREADABLE, PROTOCOL, VERSION};

/// What serve answers. A verb joins this list in the change that lets the door ask for it here.
const VERBS: [&str; 5] = ["usage", "titles", "rows", "tail", "subagents"];

#[derive(Deserialize)]
struct Request<'a> {
    id: u64,
    verb: String,
    #[serde(default)]
    args: Vec<String>,
    /// The job as written, handed to the verb as its JSON text; `null` or absent is no job.
    #[serde(borrow, default)]
    job: Option<&'a RawValue>,
}

pub fn run(args: &[String], out: &mut dyn Write) -> Result<(), VerbError> {
    if !args.is_empty() {
        return Err(VerbError::Job("serve takes no arguments: its requests come on stdin".into()));
    }
    write_header(out)?;
    let mut input = io::stdin().lock();
    let mut line = Vec::new();
    loop {
        line.clear();
        let read = input
            .read_until(b'\n', &mut line)
            .map_err(|error| VerbError::Job(format!("stdin could not be read: {error}")))?;
        if read == 0 {
            return Ok(());
        }
        let text = String::from_utf8_lossy(&line);
        let request = text.trim();
        if !request.is_empty() {
            answer(request, out)?;
        }
    }
}

fn write_header(out: &mut dyn Write) -> Result<(), VerbError> {
    // Written by hand, not with json!: its keys would come out sorted, and the header's order is part of the seam.
    let version = serde_json::to_string(VERSION).map_err(io::Error::from)?;
    let verbs = serde_json::to_string(&VERBS).map_err(io::Error::from)?;
    writeln!(out, "{{\"engine\":\"{ENGINE}\",\"protocol\":{PROTOCOL},\"verb\":\"serve\",\"version\":{version},\"verbs\":{verbs}}}")?;
    out.flush()?;
    Ok(())
}

/// Answers one request: its records, then its control line. Only a stdout that cannot be written is an error.
fn answer(text: &str, out: &mut dyn Write) -> Result<(), VerbError> {
    let request: Request<'_> = match serde_json::from_str(text) {
        Ok(request) => request,
        Err(error) => {
            let reason = format!("the request is not {{\"id\",\"verb\",\"args\",\"job\"}}: {error}");
            return write_control(out, &serde_json::json!(["refused", request_id_of(text), EXIT_JOB_UNREADABLE, reason]));
        }
    };
    let served = VERBS.contains(&request.verb.as_str()).then(|| verb_named(&request.verb)).flatten();
    let outcome = match served {
        Some(run_verb) => run_verb(&request.args, request.job.map(RawValue::get), out),
        None => Err(VerbError::Job(format!("serve answers no verb {:?}; it answers {VERBS:?}", request.verb))),
    };
    let control = match outcome {
        Ok(()) => serde_json::json!(["done", request.id]),
        Err(VerbError::Job(reason)) => serde_json::json!(["refused", request.id, EXIT_JOB_UNREADABLE, reason]),
        Err(VerbError::File(reason)) => serde_json::json!(["refused", request.id, EXIT_FILE_UNREADABLE, reason]),
        Err(VerbError::Output(error)) => return Err(VerbError::Output(error)),
    };
    write_control(out, &control)
}

/// The id of a request that did not parse whole, when it has a readable one; null otherwise.
fn request_id_of(text: &str) -> Option<u64> {
    serde_json::from_str::<Value>(text).ok()?.get("id")?.as_u64()
}

fn write_control(out: &mut dyn Write, control: &Value) -> Result<(), VerbError> {
    serde_json::to_writer(&mut *out, control).map_err(io::Error::from)?;
    out.write_all(b"\n")?;
    out.flush()?;
    Ok(())
}
