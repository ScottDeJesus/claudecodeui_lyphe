//! A reply on its way back to the CLI, copied as it passes; its log line is written when the reply has ended.

use std::pin::Pin;
use std::sync::Arc;
use std::task::{Context, Poll};
use std::time::Instant;

use axum::body::Bytes;
use futures_util::Stream;

use crate::app::App;
use crate::fail::Fail;
use crate::hash;
use crate::logline::LogLine;
use crate::stores::ChatId;
use crate::usage::UsageTap;

type Upstream = Pin<Box<dyn Stream<Item = Result<Bytes, reqwest::Error>> + Send>>;

/// The reply's bytes, passed on untouched, with a copy read for usage on the side.
pub struct TappedReply {
    inner: Upstream,
    tap: ReplyTap,
}

impl TappedReply {
    pub fn new(inner: impl Stream<Item = Result<Bytes, reqwest::Error>> + Send + 'static, tap: ReplyTap) -> TappedReply {
        TappedReply { inner: Box::pin(inner), tap }
    }
}

impl Stream for TappedReply {
    type Item = Result<Bytes, reqwest::Error>;

    fn poll_next(self: Pin<&mut Self>, context: &mut Context<'_>) -> Poll<Option<Self::Item>> {
        let this = self.get_mut();
        let polled = this.inner.as_mut().poll_next(context);
        if let Poll::Ready(Some(Ok(chunk))) = &polled {
            if let Some(usage) = this.tap.usage.as_mut() {
                usage.feed(chunk);
            }
        }
        polled
    }
}

/// Writes the request's log line when dropped, whether the reply ended or the CLI hung up.
pub struct ReplyTap {
    app: Arc<App>,
    chat: ChatId,
    line: Option<LogLine>,
    usage: Option<UsageTap>,
    started: Instant,
}

impl ReplyTap {
    pub fn new(app: Arc<App>, chat: ChatId, line: LogLine, content_type: Option<&str>, started: Instant) -> ReplyTap {
        ReplyTap { app, chat, line: Some(line), usage: Some(UsageTap::new(content_type)), started }
    }
}

impl Drop for ReplyTap {
    fn drop(&mut self) {
        let (Some(mut line), Some(usage)) = (self.line.take(), self.usage.take()) else { return };
        line.elapsed_ms = self.started.elapsed().as_millis();
        let reading = usage.finish();
        line.usage = reading.usage;
        let blocks = thinking_blocks(&reading.signatures, reading.usage.thinking);
        if blocks.is_empty() {
            line.emit();
            return;
        }
        let (app, chat) = (Arc::clone(&self.app), self.chat.clone());
        let mut record_and_emit = move || {
            if record_thinking(&app, &chat, &blocks).is_err() {
                line.fail.get_or_insert(Fail::Store);
            }
            line.emit();
        };
        match tokio::runtime::Handle::try_current() {
            Ok(runtime) => {
                runtime.spawn_blocking(record_and_emit);
            }
            Err(_) => record_and_emit(),
        }
    }
}

/// The reply's thinking tokens divided among its thinking blocks, each keyed by the hash of its signature.
fn thinking_blocks(signatures: &[String], thinking_tokens: Option<u64>) -> Vec<(String, u64)> {
    let Some(tokens) = thinking_tokens.filter(|_| !signatures.is_empty()) else { return Vec::new() };
    let count = signatures.len() as u64;
    signatures
        .iter()
        .enumerate()
        .map(|(index, signature)| {
            let share = tokens / count + u64::from((index as u64) < tokens % count);
            (hash::hex(signature.as_bytes()), share)
        })
        .collect()
}

fn record_thinking(app: &App, chat: &ChatId, blocks: &[(String, u64)]) -> Result<(), Fail> {
    match app.stores.open(chat)? {
        Some(store) => Ok(store.record_thinking(blocks)?),
        None => Ok(()),
    }
}