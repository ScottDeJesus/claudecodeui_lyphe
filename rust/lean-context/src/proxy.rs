//! Forwarding to the upstream named in X-Lean-Upstream: the messages routes with their body rewritten, every other
//! request unchanged, and the reply streamed back as received while a tee reads its usage for the log line.
//! No timeout is set anywhere (operator, 2026-12-12: no time limits on Qwen); the upstream request ends when the CLI
//! hangs up, because the reply stream is dropped with the CLI's connection.

use std::pin::Pin;
use std::sync::Arc;
use std::task::{Context, Poll};

use axum::body::{to_bytes, Body, Bytes};
use axum::extract::{Request, State};
use axum::http::{header, request, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use futures_core::Stream;
use serde_json::Value;

use crate::store::ChatId;
use crate::turns::{self, Rewrite};
use crate::AppState;

pub const BODY_LIMIT_BYTES: usize = 64 * 1024 * 1024;
const UPSTREAM_HEADER: &str = "x-lean-upstream";
const LOOPBACK_HOSTS: [&str; 3] = ["127.0.0.1", "localhost", "[::1]"];
const HOP_BY_HOP: [&str; 9] = [
    "connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "proxy-connection", "te", "trailer",
    "transfer-encoding", "upgrade",
];
/// A reply that is not an event stream (count_tokens, a non-streaming message) is read for usage up to this size.
const JSON_REPLY_SCAN_LIMIT_BYTES: usize = 4 * 1024 * 1024;

/// POST /c/{chat}/v1/messages and .../count_tokens: the body rewritten, then sent to the same path and query upstream.
pub async fn messages(State(state): State<Arc<AppState>>, request: Request) -> Response {
    let (parts, route, body) = match read_request(request).await {
        Ok(read) => read,
        Err(refusal) => return refusal,
    };
    let (upstream_body, log) = rewrite_off_thread(&state, &route.chat, body).await;
    match send(&state.client, &parts, &route, upstream_body).await {
        Ok(reply) => relay(reply, Some(log)),
        Err(error) => upstream_failed(&route, &error),
    }
}

/// Any other method or path under /c/{chat}/: forwarded as it came.
pub async fn unchanged(State(state): State<Arc<AppState>>, request: Request) -> Response {
    let (parts, route, body) = match read_request(request).await {
        Ok(read) => read,
        Err(refusal) => return refusal,
    };
    match send(&state.client, &parts, &route, body).await {
        Ok(reply) => relay(reply, None),
        Err(error) => upstream_failed(&route, &error),
    }
}

/// The request's parts, its route, and its body read whole (up to 64 MiB).
async fn read_request(request: Request) -> Result<(request::Parts, ChatRoute, Bytes), Response> {
    let (parts, body) = request.into_parts();
    let route = ChatRoute::of(&parts)?;
    let body = to_bytes(body, BODY_LIMIT_BYTES)
        .await
        .map_err(|error| refuse(StatusCode::PAYLOAD_TOO_LARGE, format!("the body is over 64 MiB or unreadable: {error}")))?;
    Ok((parts, route, body))
}

/// The checked chat id of a path /c/{chat}..., and the rest of the path after it.
pub fn chat_in_path(path: &str) -> Result<(ChatId, &str), Response> {
    let after_prefix = path.strip_prefix("/c/").unwrap_or_default();
    let (raw_chat, rest) = after_prefix.find('/').map_or((after_prefix, ""), |slash| after_prefix.split_at(slash));
    let chat = ChatId::parse(raw_chat)
        .ok_or_else(|| refuse(StatusCode::BAD_REQUEST, "the chat id must match ^[A-Za-z0-9_-]{1,128}$".to_owned()))?;
    Ok((chat, rest))
}

/// Where one request goes: its chat, and the upstream URL with the same path (less /c/{chat}) and query.
struct ChatRoute {
    chat: ChatId,
    url: String,
}

impl ChatRoute {
    fn of(parts: &request::Parts) -> Result<Self, Response> {
        let (chat, rest) = chat_in_path(parts.uri.path())?;
        let upstream = loopback_upstream(&parts.headers).ok_or_else(|| {
            let problem = "X-Lean-Upstream must be http://<host>:<port> with host 127.0.0.1, localhost or [::1]";
            refuse(StatusCode::BAD_REQUEST, problem.to_owned())
        })?;
        let query = parts.uri.query().map(|query| format!("?{query}")).unwrap_or_default();
        Ok(Self { url: format!("{upstream}{rest}{query}"), chat })
    }
}

fn loopback_upstream(headers: &HeaderMap) -> Option<String> {
    let value = headers.get(UPSTREAM_HEADER)?.to_str().ok()?;
    let authority = value.strip_prefix("http://")?.trim_end_matches('/');
    let (host, port) = authority.rsplit_once(':')?;
    let port: u16 = port.parse().ok().filter(|port| *port != 0)?;
    LOOPBACK_HOSTS.contains(&host).then(|| format!("http://{host}:{port}"))
}

/// The body to send up and the request's log, both made on the blocking pool. A CLI that hangs up during the rewrite
/// drops only the join handle: the task's output, the log, is dropped and printed when the task finishes.
async fn rewrite_off_thread(state: &Arc<AppState>, chat: &ChatId, body: Bytes) -> (Bytes, ExchangeLog) {
    let (state, task_chat, received) = (Arc::clone(state), chat.clone(), body.clone());
    let task = tokio::task::spawn_blocking(move || {
        let outcome = state.stores.chat(&task_chat).and_then(|store| turns::rewrite(&body, &store));
        let mut rewrite = outcome.unwrap_or_else(|error| {
            eprintln!("lean chat={} rewrite failed, body sent as received: {error}", task_chat.as_str());
            Rewrite::unchanged()
        });
        let bytes_in = body.len();
        let upstream_body = rewrite.body.take().map_or(body, Bytes::from);
        let log = exchange_log(&task_chat, &rewrite, bytes_in, upstream_body.len());
        (upstream_body, log)
    });
    task.await.unwrap_or_else(|error| {
        eprintln!("lean chat={} rewrite did not finish, body sent as received: {error}", chat.as_str());
        let log = exchange_log(chat, &Rewrite::unchanged(), received.len(), received.len());
        (received, log)
    })
}

fn exchange_log(chat: &ChatId, rewrite: &Rewrite, bytes_in: usize, bytes_out: usize) -> ExchangeLog {
    let (swapped, compacted) = (rewrite.swapped, rewrite.compacted);
    ExchangeLog { chat: chat.as_str().to_owned(), swapped, compacted, bytes_in, bytes_out, usage: Usage::default() }
}

async fn send(client: &reqwest::Client, parts: &request::Parts, route: &ChatRoute, body: Bytes) -> reqwest::Result<reqwest::Response> {
    let headers = without_hop_by_hop(&parts.headers, &["host", "content-length", UPSTREAM_HEADER]);
    client.request(parts.method.clone(), route.url.as_str()).headers(headers).body(body).send().await
}

fn relay(reply: reqwest::Response, log: Option<ExchangeLog>) -> Response {
    let status = reply.status();
    let headers = without_hop_by_hop(reply.headers(), &[]);
    let content_type = headers.get(header::CONTENT_TYPE).and_then(|value| value.to_str().ok()).unwrap_or_default();
    let is_event_stream = content_type.starts_with("text/event-stream");
    let body = match log {
        Some(log) => Body::from_stream(ReplyTee { reply: Box::pin(reply.bytes_stream()), scanner: UsageScanner { is_event_stream, ..UsageScanner::default() }, log }),
        None => Body::from_stream(reply.bytes_stream()),
    };
    let mut response = Response::new(body);
    *response.status_mut() = status;
    *response.headers_mut() = headers;
    response
}

/// The headers less the hop-by-hop ones, those the Connection header names, and the extra names given.
fn without_hop_by_hop(headers: &HeaderMap, also_dropped: &[&str]) -> HeaderMap {
    let named_by_connection: Vec<String> = headers
        .get_all(header::CONNECTION)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(','))
        .map(|name| name.trim().to_ascii_lowercase())
        .collect();
    let mut kept = HeaderMap::new();
    for (name, value) in headers {
        let name_text = name.as_str();
        let is_dropped = HOP_BY_HOP.contains(&name_text)
            || also_dropped.contains(&name_text)
            || named_by_connection.iter().any(|named| named == name_text);
        if !is_dropped {
            kept.append(name.clone(), value.clone());
        }
    }
    kept
}

fn upstream_failed(route: &ChatRoute, error: &reqwest::Error) -> Response {
    refuse(StatusCode::BAD_GATEWAY, format!("the upstream {} did not answer: {error}", route.url))
}

fn refuse(status: StatusCode, problem: String) -> Response {
    (status, format!("lean-context: {problem}\n")).into_response()
}

type ReplyStream = Pin<Box<dyn Stream<Item = reqwest::Result<Bytes>> + Send>>;

/// The reply's body as it streams back, read on the way for usage, which the log takes when the stream is
/// dropped: at its end, or when the CLI hangs up.
struct ReplyTee {
    reply: ReplyStream,
    scanner: UsageScanner,
    log: ExchangeLog,
}

impl Stream for ReplyTee {
    type Item = reqwest::Result<Bytes>;

    fn poll_next(self: Pin<&mut Self>, context: &mut Context<'_>) -> Poll<Option<Self::Item>> {
        let tee = self.get_mut();
        let polled = tee.reply.as_mut().poll_next(context);
        if let Poll::Ready(Some(Ok(chunk))) = &polled {
            tee.scanner.feed(chunk);
        }
        polled
    }
}

impl Drop for ReplyTee {
    fn drop(&mut self) {
        self.log.usage = self.scanner.finish();
    }
}

#[derive(Default, Clone, Copy)]
struct Usage {
    input_tokens: Option<u64>,
    cache_read: Option<u64>,
    prompt_n: Option<u64>,
}

/// Reads message_start usage and message_delta timings from an event stream, or the same fields from a JSON reply.
#[derive(Default)]
struct UsageScanner {
    is_event_stream: bool,
    pending: Vec<u8>,
    json_too_large: bool,
    usage: Usage,
}

impl UsageScanner {
    fn feed(&mut self, chunk: &[u8]) {
        if !self.is_event_stream {
            self.json_too_large |= self.pending.len() + chunk.len() > JSON_REPLY_SCAN_LIMIT_BYTES;
            if self.json_too_large {
                self.pending = Vec::new();
            } else {
                self.pending.extend_from_slice(chunk);
            }
            return;
        }
        let mut scan_from = self.pending.len();
        self.pending.extend_from_slice(chunk);
        while let Some(offset) = self.pending[scan_from..].iter().position(|byte| *byte == b'\n') {
            let line: Vec<u8> = self.pending.drain(..=scan_from + offset).collect();
            self.read_event_line(&line);
            scan_from = 0;
        }
    }

    fn read_event_line(&mut self, line: &[u8]) {
        let Some(data) = line.strip_prefix(b"data:") else { return };
        let Ok(event) = serde_json::from_slice::<Value>(data.trim_ascii()) else { return };
        match event.get("type").and_then(Value::as_str) {
            Some("message_start") => {
                let usage = &event["message"]["usage"];
                self.usage.input_tokens = usage["input_tokens"].as_u64();
                self.usage.cache_read = usage["cache_read_input_tokens"].as_u64();
            }
            Some("message_delta") => {
                if let Some(prompt_n) = event["timings"]["prompt_n"].as_u64() {
                    self.usage.prompt_n = Some(prompt_n);
                }
            }
            _ => {}
        }
    }

    fn finish(&mut self) -> Usage {
        if self.is_event_stream || self.json_too_large {
            return self.usage;
        }
        if let Ok(reply) = serde_json::from_slice::<Value>(&self.pending) {
            self.usage.input_tokens = reply["usage"]["input_tokens"].as_u64().or_else(|| reply["input_tokens"].as_u64());
            self.usage.cache_read = reply["usage"]["cache_read_input_tokens"].as_u64();
            self.usage.prompt_n = reply["timings"]["prompt_n"].as_u64();
        }
        self.usage
    }
}

/// One messages request, as the journal reads it.
struct ExchangeLog {
    chat: String,
    swapped: usize,
    compacted: usize,
    bytes_in: usize,
    bytes_out: usize,
    usage: Usage,
}

/// Printed on drop, so every messages request leaves one line: after its reply, on an upstream error, and when the
/// CLI hangs up during the rewrite or before the upstream answered. A figure the reply never gave prints as `-`, never as a 0 it did not say.
impl Drop for ExchangeLog {
    fn drop(&mut self) {
        let shown = |figure: Option<u64>| figure.map_or_else(|| "-".to_owned(), |figure| figure.to_string());
        println!(
            "lean chat={} swapped={} compacted={} bytes={}->{} input_tokens={} cache_read={} prompt_n={}",
            self.chat, self.swapped, self.compacted, self.bytes_in, self.bytes_out,
            shown(self.usage.input_tokens), shown(self.usage.cache_read), shown(self.usage.prompt_n),
        );
    }
}
