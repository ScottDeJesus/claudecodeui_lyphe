//! `transcript-engine rows`: the history reader's line walk. Its job (stdin for a one-shot run, the
//! request's `job` over serve) is {"file":"/abs/x.jsonl","session":"<provider session id>"}; its
//! records are every kept row, its line as written with nothing wrapped round it, in file order. A
//! path that is not absolute refuses the job (2); a file that cannot be read refuses it (3).
//!
//! A row is kept when its line is an object whose `sessionId` is the job's `session` and which is not
//! a turn lookalike (`is_claude_turn_lookalike`). A resume replays the whole conversation back into the
//! same file, so one `uuid` can be written many times over; those copies are byte-identical replays,
//! not edits (a real edit gets a fresh uuid), so a kept row whose string `uuid` was already seen takes
//! the earlier copy's place, where the earlier copy stood. A row with no string `uuid` always stands.
//! Every record is written after the file's last line. Its caller is the Claude provider's history
//! reader (claude-sessions.provider.ts), through the door's `readClaudeHistoryRows`.

use std::borrow::Cow;
use std::collections::hash_map::Entry;
use std::collections::HashMap;
use std::fmt;
use std::io::Write;
use std::path::Path;

use serde::de::{self, Deserializer, IgnoredAny, MapAccess, SeqAccess, Visitor};
use serde::Deserialize;
use serde_json::Value;

use crate::lines::{lines, parse_row, with_file_bytes, Row};
use crate::search::is_claude_turn_lookalike;
use crate::VerbError;

#[derive(Deserialize)]
struct RowsJob {
    file: String,
    session: String,
}

/// The four fields the keep rule reads, each kept only when it is a string. Read by hand rather than
/// derived, for JSON.parse's sake: a field of another type is absent instead of refusing the row, a
/// repeated key is the last one written, and everything else is skipped unvalidated, so a lone
/// surrogate escape in a row's content keeps the row as it did in the readline reader.
#[derive(Default)]
struct HistoryRow<'a> {
    session_id: Option<Cow<'a, str>>,
    uuid: Option<Cow<'a, str>>,
    kind: Option<Cow<'a, str>>,
    role: Option<Cow<'a, str>>,
}

#[derive(Deserialize)]
#[serde(field_identifier)]
enum RowField {
    #[serde(rename = "sessionId")]
    SessionId,
    #[serde(rename = "uuid")]
    Uuid,
    #[serde(rename = "type")]
    Kind,
    #[serde(rename = "message")]
    Message,
    #[serde(other)]
    Other,
}

#[derive(Deserialize)]
#[serde(field_identifier, rename_all = "lowercase")]
enum MessageField {
    Role,
    #[serde(other)]
    Other,
}

impl<'de> Deserialize<'de> for HistoryRow<'de> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        deserializer.deserialize_map(HistoryRowVisitor)
    }
}

struct HistoryRowVisitor;

impl<'de> Visitor<'de> for HistoryRowVisitor {
    type Value = HistoryRow<'de>;

    fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("a transcript row object")
    }

    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<HistoryRow<'de>, A::Error> {
        let mut row = HistoryRow::default();
        while let Some(field) = map.next_key::<RowField>()? {
            match field {
                RowField::SessionId => row.session_id = map.next_value::<StringOrAbsent<'de>>()?.0,
                RowField::Uuid => row.uuid = map.next_value::<StringOrAbsent<'de>>()?.0,
                RowField::Kind => row.kind = map.next_value::<StringOrAbsent<'de>>()?.0,
                RowField::Message => row.role = map.next_value::<MessageRole<'de>>()?.0,
                RowField::Other => {
                    map.next_value::<IgnoredAny>()?;
                }
            }
        }
        Ok(row)
    }
}

/// A value that counts only when it is a string; any other value is skipped and reads as absent.
struct StringOrAbsent<'a>(Option<Cow<'a, str>>);

/// A message's `role` when the message is an object and the role a string; absent otherwise.
struct MessageRole<'a>(Option<Cow<'a, str>>);

impl<'de> Deserialize<'de> for StringOrAbsent<'de> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        deserializer.deserialize_any(AbsentUnlessVisitor { read_role: false }).map(StringOrAbsent)
    }
}

impl<'de> Deserialize<'de> for MessageRole<'de> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        deserializer.deserialize_any(AbsentUnlessVisitor { read_role: true }).map(MessageRole)
    }
}

/// Reads any value: a string is kept unless `read_role` is set, an object yields its `role` only when
/// `read_role` is set, and everything else is skipped as absent.
struct AbsentUnlessVisitor {
    read_role: bool,
}

impl<'de> Visitor<'de> for AbsentUnlessVisitor {
    type Value = Option<Cow<'de, str>>;

    fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("any JSON value")
    }

    fn visit_borrowed_str<E: de::Error>(self, value: &'de str) -> Result<Self::Value, E> {
        Ok((!self.read_role).then_some(Cow::Borrowed(value)))
    }

    fn visit_str<E: de::Error>(self, value: &str) -> Result<Self::Value, E> {
        Ok((!self.read_role).then(|| Cow::Owned(value.to_owned())))
    }

    fn visit_bool<E: de::Error>(self, _: bool) -> Result<Self::Value, E> {
        Ok(None)
    }

    fn visit_i64<E: de::Error>(self, _: i64) -> Result<Self::Value, E> {
        Ok(None)
    }

    fn visit_u64<E: de::Error>(self, _: u64) -> Result<Self::Value, E> {
        Ok(None)
    }

    fn visit_f64<E: de::Error>(self, _: f64) -> Result<Self::Value, E> {
        Ok(None)
    }

    fn visit_unit<E: de::Error>(self) -> Result<Self::Value, E> {
        Ok(None)
    }

    fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<Self::Value, A::Error> {
        while seq.next_element::<IgnoredAny>()?.is_some() {}
        Ok(None)
    }

    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Self::Value, A::Error> {
        let mut role = None;
        while let Some(field) = map.next_key::<MessageField>()? {
            match field {
                MessageField::Role if self.read_role => role = map.next_value::<StringOrAbsent<'de>>()?.0,
                _ => {
                    map.next_value::<IgnoredAny>()?;
                }
            }
        }
        Ok(role)
    }
}

pub fn run(args: &[String], job: Option<&str>, out: &mut dyn Write) -> Result<(), VerbError> {
    if !args.is_empty() {
        return Err(VerbError::Job("rows takes no arguments: its job names the file".into()));
    }
    let job: RowsJob = serde_json::from_str(job.unwrap_or("null"))
        .map_err(|error| VerbError::Job(format!("the rows job is not {{\"file\",\"session\"}}: {error}")))?;
    let path = Path::new(&job.file);
    if !path.is_absolute() {
        return Err(VerbError::Job(format!("rows needs an absolute path, not {}", path.display())));
    }
    with_file_bytes(path, |bytes| write_kept_lines(&kept_lines(bytes, &job.session), out))
        .map_err(|error| VerbError::File(format!("{} could not be read: {error}", path.display())))?
}

/// The kept rows' lines in file order, a re-written uuid in its first copy's place.
fn kept_lines<'bytes>(bytes: &'bytes [u8], session: &str) -> Vec<Cow<'bytes, str>> {
    let mut kept: Vec<Cow<'bytes, str>> = Vec::new();
    let mut slot_by_uuid: HashMap<String, usize> = HashMap::new();
    for line in lines(bytes) {
        let Some(uuid) = kept_row_uuid(&line, session) else { continue };
        let Some(uuid) = uuid else {
            kept.push(line);
            continue;
        };
        match slot_by_uuid.entry(uuid) {
            Entry::Occupied(slot) => kept[*slot.get()] = line,
            Entry::Vacant(slot) => {
                slot.insert(kept.len());
                kept.push(line);
            }
        }
    }
    kept
}

/// `None` for a line that is not kept; else the kept row's string `uuid`, when it has one.
fn kept_row_uuid(line: &str, session: &str) -> Option<Option<String>> {
    // Only an object is a row; checked first because a typed struct would also read a JSON array.
    if !line.starts_with('{') {
        return None;
    }
    match parse_row::<HistoryRow<'_>>(line)? {
        Row::Typed(row) => {
            let is_kept = row.session_id.as_deref() == Some(session) && !is_claude_turn_lookalike(row.role.as_deref(), row.kind.as_deref());
            is_kept.then(|| row.uuid.map(Cow::into_owned))
        }
        Row::Loose(value) => loose_row_uuid(&value, session),
    }
}

/// The same rule over a line the hand read refused but a plain JSON read accepts.
fn loose_row_uuid(value: &Value, session: &str) -> Option<Option<String>> {
    let row = value.as_object()?;
    if row.get("sessionId").and_then(Value::as_str) != Some(session) {
        return None;
    }
    let role = row.get("message").and_then(Value::as_object).and_then(|message| message.get("role")).and_then(Value::as_str);
    if is_claude_turn_lookalike(role, row.get("type").and_then(Value::as_str)) {
        return None;
    }
    Some(row.get("uuid").and_then(Value::as_str).map(str::to_owned))
}

fn write_kept_lines(kept: &[Cow<'_, str>], out: &mut dyn Write) -> Result<(), VerbError> {
    for line in kept {
        out.write_all(line.as_bytes())?;
        out.write_all(b"\n")?;
    }
    Ok(())
}
