//! Forwarding a request to its upstream and streaming the reply back as it arrives.

use std::sync::Arc;
use std::time::Instant;

use axum::body::{Body, Bytes};
use axum::http::header::{HeaderName, ACCEPT_ENCODING, CONNECTION, CONTENT_LENGTH, CONTENT_TYPE, HOST};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode};
use axum::response::Response;

use crate::app::App;
use crate::logline::LogLine;
use crate::reply::{ReplyTap, TappedReply};
use crate::respond::plain;
use crate::stores::ChatId;

const HOP_BY_HOP: [&str; 9] = [
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
    "expect",
];
const LEAN_HEADER_PREFIX: &str = "x-lean-";

pub struct Outgoing<'a> {
    pub upstream: &'a str,
    pub method: Method,
    pub path_and_query: String,
    pub headers: &'a HeaderMap,
    pub body: Bytes,
    /// A rewritten route asks for an identity encoding, so the reply can be read as it passes.
    pub asks_identity: bool,
}

/// Sends the request and returns the reply as a stream; the log line is written when that stream ends.
pub async fn forward(app: Arc<App>, chat: ChatId, outgoing: Outgoing<'_>, mut line: LogLine, started: Instant) -> Response {
    line.bytes_out = outgoing.body.len();
    let url = format!("{}{}", outgoing.upstream, outgoing.path_and_query);
    let request = app
        .client
        .request(outgoing.method, url)
        .headers(request_headers(outgoing.headers, outgoing.asks_identity))
        .body(outgoing.body);
    let reply = match request.send().await {
        Ok(reply) => reply,
        Err(error) => {
            eprintln!("lean-context: upstream {} did not answer chat {}: {error}", outgoing.upstream, chat.as_str());
            line.status = StatusCode::BAD_GATEWAY.as_u16();
            line.elapsed_ms = started.elapsed().as_millis();
            line.emit();
            return plain(StatusCode::BAD_GATEWAY, "lean-context: upstream unreachable");
        }
    };
    line.status = reply.status().as_u16();
    let content_type = reply.headers().get(CONTENT_TYPE).and_then(|value| value.to_str().ok()).map(str::to_owned);
    let status = reply.status();
    let headers = response_headers(reply.headers());
    let tap = ReplyTap::new(app, chat, line, content_type.as_deref(), started);
    let mut response = Response::new(Body::from_stream(TappedReply::new(reply.bytes_stream(), tap)));
    *response.status_mut() = status;
    *response.headers_mut() = headers;
    response
}

/// The request's headers as sent, less the hop-by-hop ones, `host`, `content-length` (the body is whole and
/// reqwest counts it) and every `x-lean-*`.
fn request_headers(sent: &HeaderMap, asks_identity: bool) -> HeaderMap {
    let listed = connection_listed(sent);
    let mut kept = HeaderMap::new();
    for (name, value) in sent {
        let is_ours = name == HOST || name == CONTENT_LENGTH || name.as_str().starts_with(LEAN_HEADER_PREFIX);
        if !is_ours && !is_hop_by_hop(name, &listed) {
            kept.append(name.clone(), value.clone());
        }
    }
    if asks_identity {
        kept.insert(ACCEPT_ENCODING, HeaderValue::from_static("identity"));
    }
    kept
}

fn response_headers(sent: &HeaderMap) -> HeaderMap {
    let listed = connection_listed(sent);
    let mut kept = HeaderMap::new();
    for (name, value) in sent {
        if !is_hop_by_hop(name, &listed) {
            kept.append(name.clone(), value.clone());
        }
    }
    kept
}

/// The header names a `Connection` header lists are hop-by-hop for this message too.
fn connection_listed(headers: &HeaderMap) -> Vec<String> {
    headers
        .get_all(CONNECTION)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(','))
        .map(|token| token.trim().to_ascii_lowercase())
        .filter(|token| !token.is_empty())
        .collect()
}

fn is_hop_by_hop(name: &HeaderName, listed: &[String]) -> bool {
    HOP_BY_HOP.contains(&name.as_str()) || listed.iter().any(|token| token == name.as_str())
}