//! A background agent's report, which arrives as a user text block wrapped in a system reminder.

use std::ops::Range;

use crate::short::{clip, first_non_empty_line, thousands};

const WRAPPER_OPEN: &str = "<system-reminder>";
const BANNER: &str = "[SYSTEM NOTIFICATION - NOT USER INPUT]";
const TASK_TAG: &str = "<task-notification>";
const RESULT_OPEN: &str = "<result>";
const RESULT_CLOSE: &str = "</result>";
const SUMMARY_OPEN: &str = "<summary>";
const SUMMARY_CLOSE: &str = "</summary>";
const STARTS_MAX_CHARS: usize = 80;

pub struct Notice {
    pub summary: String,
    pub report: String,
}

/// A notice opens with the wrapper, then the banner on its own line, and holds a task notification.
pub fn parse(text: &str) -> Option<Notice> {
    let after_banner = text.strip_prefix(WRAPPER_OPEN)?.trim_start().strip_prefix(BANNER)?;
    if !(after_banner.is_empty() || after_banner.starts_with(['\n', '\r'])) {
        return None;
    }
    let report = text.get(report_range(text)?)?.to_owned();
    Some(Notice { summary: summary_of(text), report })
}

/// The report: between the first `<result>` after the task tag and the last `</result>` of the text.
pub fn report_range(text: &str) -> Option<Range<usize>> {
    let after_tag = text.find(TASK_TAG)? + TASK_TAG.len();
    let start = after_tag + text.get(after_tag..)?.find(RESULT_OPEN)? + RESULT_OPEN.len();
    let end = text.rfind(RESULT_CLOSE)?;
    (end >= start).then_some(start..end)
}

/// The report's place in a JSON string literal as received, so only those bytes need replacing.
/// `None` when the tags are not written out plainly there.
pub fn raw_report_range(literal: &str) -> Option<Range<usize>> {
    let inside = literal.strip_prefix('"')?.strip_suffix('"')?;
    report_range(inside).map(|range| range.start + 1..range.end + 1)
}

pub fn short_form(key: &str, report: &str) -> String {
    let starts = clip(first_non_empty_line(report), STARTS_MAX_CHARS);
    format!(
        "[lean {key}] agent report · {} lines · {} chars · read in full when it arrived and now kept in this chat's store (fetch {key}) · starts: \"{starts}\"",
        thousands(report.lines().count()),
        thousands(report.chars().count())
    )
}

fn summary_of(text: &str) -> String {
    let Some(open) = text.find(SUMMARY_OPEN) else { return String::new() };
    let start = open + SUMMARY_OPEN.len();
    let Some(length) = text.get(start..).and_then(|rest| rest.find(SUMMARY_CLOSE)) else { return String::new() };
    text.get(start..start + length).unwrap_or("").trim().to_owned()
}