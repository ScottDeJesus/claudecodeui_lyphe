//! Reads a reply's usage and its thinking signatures from a copy of the stream, as it passes.

use serde::Deserialize;

const JSON_COPY_LIMIT_BYTES: usize = 16 * 1024 * 1024;
const EVENT_LINE_LIMIT_BYTES: usize = 8 * 1024 * 1024;
const SIGNATURE_DELTA: &str = "signature_delta";

/// The reply's own usage; `None` for a number the reply did not carry.
#[derive(Debug, Clone, Copy, Default)]
pub struct Usage {
    pub input: Option<u64>,
    pub cache_read: Option<u64>,
    pub cache_write: Option<u64>,
    pub output: Option<u64>,
    pub thinking: Option<u64>,
}

pub struct Reading {
    pub usage: Usage,
    /// One per thinking block of the reply, in order.
    pub signatures: Vec<String>,
}

#[derive(Deserialize)]
struct UsageWire {
    input_tokens: Option<u64>,
    cache_read_input_tokens: Option<u64>,
    cache_creation_input_tokens: Option<u64>,
    output_tokens: Option<u64>,
    output_tokens_details: Option<DetailsWire>,
}

#[derive(Deserialize)]
struct DetailsWire {
    thinking_tokens: Option<u64>,
}

#[derive(Deserialize)]
struct EventWire {
    message: Option<EventMessageWire>,
    usage: Option<UsageWire>,
    delta: Option<DeltaWire>,
}

#[derive(Deserialize)]
struct EventMessageWire {
    usage: Option<UsageWire>,
}

#[derive(Deserialize)]
struct DeltaWire {
    #[serde(rename = "type")]
    kind: Option<String>,
    signature: Option<String>,
}

#[derive(Deserialize)]
struct BodyWire {
    usage: Option<UsageWire>,
    content: Option<Vec<BodyBlockWire>>,
}

#[derive(Deserialize)]
struct BodyBlockWire {
    #[serde(rename = "type")]
    kind: Option<String>,
    signature: Option<String>,
}

enum Format {
    EventStream,
    Json,
}

pub struct UsageTap {
    format: Format,
    buffer: Vec<u8>,
    overflowed: bool,
    usage: Usage,
    signatures: Vec<String>,
}

impl UsageTap {
    pub fn new(content_type: Option<&str>) -> UsageTap {
        let is_stream = content_type.is_some_and(|value| value.trim_start().starts_with("text/event-stream"));
        UsageTap {
            format: if is_stream { Format::EventStream } else { Format::Json },
            buffer: Vec::new(),
            overflowed: false,
            usage: Usage::default(),
            signatures: Vec::new(),
        }
    }

    pub fn feed(&mut self, chunk: &[u8]) {
        match self.format {
            Format::EventStream => self.feed_events(chunk),
            Format::Json => {
                if self.buffer.len() + chunk.len() > JSON_COPY_LIMIT_BYTES {
                    self.overflowed = true;
                } else if !self.overflowed {
                    self.buffer.extend_from_slice(chunk);
                }
            }
        }
    }

    pub fn finish(mut self) -> Reading {
        if matches!(self.format, Format::Json) && !self.overflowed {
            self.read_json_body();
        }
        Reading { usage: self.usage, signatures: self.signatures }
    }

    fn feed_events(&mut self, chunk: &[u8]) {
        self.buffer.extend_from_slice(chunk);
        let buffer = std::mem::take(&mut self.buffer);
        let mut consumed = 0;
        while let Some(offset) = buffer[consumed..].iter().position(|&byte| byte == b'\n') {
            self.read_event_line(&buffer[consumed..consumed + offset]);
            consumed += offset + 1;
        }
        let rest = &buffer[consumed..];
        // A line with no end in sight is not an event; keeping it would only grow without bound.
        if rest.len() <= EVENT_LINE_LIMIT_BYTES {
            self.buffer = rest.to_vec();
        }
    }

    fn read_event_line(&mut self, line: &[u8]) {
        let Some(data) = std::str::from_utf8(line).ok().and_then(|text| text.strip_prefix("data:")) else { return };
        if !(data.contains("\"usage\"") || data.contains(SIGNATURE_DELTA)) {
            return;
        }
        let Ok(event) = serde_json::from_str::<EventWire>(data.trim()) else { return };
        if let Some(usage) = event.message.and_then(|message| message.usage) {
            self.merge(&usage);
        }
        if let Some(usage) = &event.usage {
            self.merge(usage);
        }
        if let Some(delta) = event.delta {
            if delta.kind.as_deref() == Some(SIGNATURE_DELTA) {
                self.signatures.extend(delta.signature);
            }
        }
    }

    fn read_json_body(&mut self) {
        let Ok(body) = serde_json::from_slice::<BodyWire>(&self.buffer) else { return };
        if let Some(usage) = &body.usage {
            self.merge(usage);
        }
        let thinking = body.content.unwrap_or_default().into_iter().filter(|block| block.kind.as_deref() == Some("thinking"));
        self.signatures.extend(thinking.filter_map(|block| block.signature));
    }

    fn merge(&mut self, wire: &UsageWire) {
        let usage = &mut self.usage;
        usage.input = wire.input_tokens.or(usage.input);
        usage.cache_read = wire.cache_read_input_tokens.or(usage.cache_read);
        usage.cache_write = wire.cache_creation_input_tokens.or(usage.cache_write);
        usage.output = wire.output_tokens.or(usage.output);
        let thinking = wire.output_tokens_details.as_ref().and_then(|details| details.thinking_tokens);
        usage.thinking = thinking.or(usage.thinking);
    }
}