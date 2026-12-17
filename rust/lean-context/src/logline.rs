//! The one line per request, on stdout, written when its reply has ended.

use std::fmt;
use std::io::Write;

use crate::fail::Fail;
use crate::rewrite::Counts;
use crate::usage::Usage;

pub struct LogLine {
    pub chat: String,
    pub route: &'static str,
    pub class: String,
    pub status: u16,
    pub counts: Counts,
    pub bytes_in: usize,
    pub bytes_out: usize,
    pub usage: Usage,
    pub elapsed_ms: u128,
    pub fail: Option<Fail>,
}

impl LogLine {
    pub fn emit(&self) {
        // A closed stdout means nobody reads the log; the service must not stop serving for it.
        let _ = writeln!(std::io::stdout().lock(), "{self}");
    }
}

impl fmt::Display for LogLine {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        let counts = &self.counts;
        write!(
            formatter,
            "lean chat={} route={} class={} status={} swapped={} compacted={} notices={} pointers={} think_dropped={} think_freed={} bytes_in={} bytes_out={} in={} cache_read={} cache_write={} out={} think={} ms={}",
            self.chat,
            self.route,
            self.class,
            self.status,
            counts.swapped,
            counts.compacted,
            counts.notices,
            counts.pointers,
            counts.think_dropped,
            counts.think_freed,
            self.bytes_in,
            self.bytes_out,
            number_or_dash(self.usage.input),
            number_or_dash(self.usage.cache_read),
            number_or_dash(self.usage.cache_write),
            number_or_dash(self.usage.output),
            number_or_dash(self.usage.thinking),
            self.elapsed_ms,
        )?;
        match self.fail {
            Some(fail) => write!(formatter, " fail={}", fail.word()),
            None => Ok(()),
        }
    }
}

fn number_or_dash(number: Option<u64>) -> String {
    number.map_or_else(|| "-".to_owned(), |number| number.to_string())
}