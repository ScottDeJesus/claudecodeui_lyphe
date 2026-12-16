//! The routes: which request is whose, and the answers the service gives itself.

use std::sync::Arc;
use std::time::Instant;

use axum::body::{to_bytes, Body, Bytes};
use axum::extract::{Request, State};
use axum::http::header::{ALLOW, CONTENT_ENCODING};
use axum::http::request::Parts;
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode};
use axum::response::Response;

use crate::app::App;
use crate::config::CHARS_PER_TOKEN;
use crate::fail::Fail;
use crate::logline::LogLine;
use crate::mcp;
use crate::proxy::{forward, Outgoing};
use crate::respond::{json, plain, DeleteAnswer, Health, StatsAnswer};
use crate::rewrite::{rewrite, Counts, Options};
use crate::store::{StoreError, StoreStats};
use crate::stores::ChatId;
use crate::usage::Usage;

const UPSTREAM_HEADER: &str = "x-lean-upstream";
const DROP_THINKING_HEADER: &str = "x-lean-drop-thinking";
const REQUEST_CLASS_HEADER: &str = "x-claude-code-request-class";
const CLASS_MAX_CHARS: usize = 40;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Route {
    Messages,
    CountTokens,
    Mcp,
    Stats,
    Delete,
    Forward,
}

impl Route {
    fn classify(method: &Method, tail: &str) -> Route {
        match (method, tail) {
            (&Method::DELETE, "") => Route::Delete,
            (&Method::GET, "/stats") => Route::Stats,
            (_, "/mcp") => Route::Mcp,
            (&Method::POST, "/v1/messages") => Route::Messages,
            (&Method::POST, "/v1/messages/count_tokens") => Route::CountTokens,
            _ => Route::Forward,
        }
    }

    fn name(self) -> &'static str {
        match self {
            Route::Messages => "messages",
            Route::CountTokens => "count_tokens",
            Route::Mcp => "mcp",
            Route::Stats => "stats",
            Route::Delete => "delete",
            Route::Forward => "forward",
        }
    }

    fn rewrites(self) -> bool {
        matches!(self, Route::Messages | Route::CountTokens)
    }
}

/// One request's identity: whose chat, which route, and when it began.
struct Visit {
    chat: ChatId,
    route: Route,
    class: String,
    started: Instant,
}

impl Visit {
    fn line(&self, status: StatusCode, bytes_in: usize) -> LogLine {
        LogLine {
            chat: self.chat.as_str().to_owned(),
            route: self.route.name(),
            class: self.class.clone(),
            status: status.as_u16(),
            counts: Counts::default(),
            bytes_in,
            bytes_out: 0,
            usage: Usage::default(),
            elapsed_ms: 0,
            fail: None,
        }
    }

    /// An answer the service gives itself: logged now, since nothing follows it.
    fn answer(&self, status: StatusCode, bytes_in: usize, response: Response) -> Response {
        let mut line = self.line(status, bytes_in);
        line.elapsed_ms = self.started.elapsed().as_millis();
        line.emit();
        response
    }
}

pub async fn handle(State(app): State<Arc<App>>, request: Request) -> Response {
    let started = Instant::now();
    let (parts, body) = request.into_parts();
    let path = parts.uri.path().to_owned();
    if path == "/health" {
        return health(&app, &parts.method);
    }
    let Some(rest) = path.strip_prefix("/c/") else {
        return plain(StatusCode::NOT_FOUND, "lean-context: not found");
    };
    let chat_text = rest.split('/').next().unwrap_or("");
    let tail = &rest[chat_text.len()..];
    let Some(chat) = ChatId::parse(chat_text) else {
        return plain(StatusCode::BAD_REQUEST, "lean-context: bad chat id");
    };
    let route = Route::classify(&parts.method, tail);
    let visit = Visit { chat, route, class: class_of(&parts.headers), started };
    match route {
        Route::Stats => stats(app, visit).await,
        Route::Delete => delete(app, visit).await,
        Route::Mcp => serve_mcp(app, visit, &parts.method, body).await,
        Route::Messages | Route::CountTokens | Route::Forward => proxied(app, visit, parts, body, tail).await,
    }
}

fn health(app: &App, method: &Method) -> Response {
    if method != Method::GET {
        return plain(StatusCode::METHOD_NOT_ALLOWED, "lean-context: GET only");
    }
    json(&Health { service: "lean-context", version: env!("CARGO_PKG_VERSION"), upstreams: &app.config.upstreams })
}

async fn stats(app: Arc<App>, visit: Visit) -> Response {
    let chat = visit.chat.clone();
    let read = tokio::task::spawn_blocking(move || -> Result<StoreStats, StoreError> {
        match app.stores.existing(&chat)? {
            Some(store) => store.stats(),
            None => Ok(StoreStats { keys: 0, freed_chars: 0 }),
        }
    })
    .await;
    match read {
        Ok(Ok(stats)) => {
            let freed_tokens = (stats.freed_chars + CHARS_PER_TOKEN / 2) / CHARS_PER_TOKEN;
            let answer = StatsAnswer { keys: stats.keys, freed_chars: stats.freed_chars, freed_tokens };
            visit.answer(StatusCode::OK, 0, json(&answer))
        }
        Ok(Err(error)) => store_unavailable(&visit, &error.to_string()),
        Err(error) => store_unavailable(&visit, &error.to_string()),
    }
}

async fn delete(app: Arc<App>, visit: Visit) -> Response {
    let chat = visit.chat.clone();
    let removal = tokio::task::spawn_blocking(move || app.stores.delete(&chat)).await;
    match removal {
        Ok(Ok(deleted)) => {
            visit.answer(StatusCode::OK, 0, json(&DeleteAnswer { deleted }))
        }
        Ok(Err(error)) => store_unavailable(&visit, &error.to_string()),
        Err(error) => store_unavailable(&visit, &error.to_string()),
    }
}

fn store_unavailable(visit: &Visit, cause: &str) -> Response {
    eprintln!("lean-context: chat {}: store unavailable: {cause}", visit.chat.as_str());
    let response = plain(StatusCode::INTERNAL_SERVER_ERROR, "lean-context: store unavailable");
    visit.answer(StatusCode::INTERNAL_SERVER_ERROR, 0, response)
}

/// The `lean` MCP server: one JSON-RPC message in, one reply out; any other method is refused.
async fn serve_mcp(app: Arc<App>, visit: Visit, method: &Method, body: Body) -> Response {
    if method != Method::POST {
        let mut response = plain(StatusCode::METHOD_NOT_ALLOWED, "lean-context: POST only");
        response.headers_mut().insert(ALLOW, HeaderValue::from_static("POST"));
        return visit.answer(StatusCode::METHOD_NOT_ALLOWED, 0, response);
    }
    let received = match to_bytes(body, usize::MAX).await {
        Ok(bytes) => bytes,
        Err(error) => {
            eprintln!("lean-context: chat {}: MCP request body could not be read: {error}", visit.chat.as_str());
            let response = plain(StatusCode::BAD_REQUEST, "lean-context: request body could not be read");
            return visit.answer(StatusCode::BAD_REQUEST, 0, response);
        }
    };
    let bytes_in = received.len();
    let chat = visit.chat.clone();
    let work = tokio::task::spawn_blocking(move || mcp::answer(&app.stores, &chat, &received)).await;
    match work {
        Ok(reply) => {
            let mut line = visit.line(reply.status, bytes_in);
            line.bytes_out = reply.body.as_ref().map_or(0, String::len);
            line.elapsed_ms = visit.started.elapsed().as_millis();
            line.emit();
            reply.into_response()
        }
        Err(error) => store_unavailable(&visit, &error.to_string()),
    }
}
async fn proxied(app: Arc<App>, visit: Visit, parts: Parts, body: Body, tail: &str) -> Response {
    let requested = match parts.headers.get(UPSTREAM_HEADER).map(HeaderValue::to_str) {
        None => None,
        Some(Ok(origin)) => Some(origin),
        Some(Err(_)) => return refuse_upstream(&visit),
    };
    let Some(upstream) = app.config.pick_upstream(requested).map(str::to_owned) else {
        return refuse_upstream(&visit);
    };
    let received = match to_bytes(body, usize::MAX).await {
        Ok(bytes) => bytes,
        Err(error) => {
            eprintln!("lean-context: chat {}: request body could not be read: {error}", visit.chat.as_str());
            let response = plain(StatusCode::BAD_REQUEST, "lean-context: request body could not be read");
            return visit.answer(StatusCode::BAD_REQUEST, 0, response);
        }
    };
    let bytes_in = received.len();
    let prepared = prepare(&app, &visit, &parts.headers, received).await;
    let mut line = visit.line(StatusCode::OK, bytes_in);
    line.counts = prepared.counts;
    line.fail = prepared.fail;
    let path = if tail.is_empty() { "/" } else { tail };
    let path_and_query = match parts.uri.query() {
        Some(query) => format!("{path}?{query}"),
        None => path.to_owned(),
    };
    let outgoing = Outgoing {
        upstream: &upstream,
        method: parts.method,
        path_and_query,
        headers: &parts.headers,
        body: prepared.body,
        asks_identity: visit.route.rewrites(),
    };
    forward(app, visit.chat, outgoing, line, visit.started).await
}

fn refuse_upstream(visit: &Visit) -> Response {
    let response = plain(StatusCode::FORBIDDEN, "lean-context: upstream not allowed");
    visit.answer(StatusCode::FORBIDDEN, 0, response)
}

struct Prepared {
    body: Bytes,
    counts: Counts,
    fail: Option<Fail>,
}

impl Prepared {
    fn as_received(body: Bytes, fail: Option<Fail>) -> Prepared {
        Prepared { body, counts: Counts::default(), fail }
    }
}

/// The body that goes upstream: rewritten on the two rewritten routes, the bytes as received otherwise and
/// whenever anything fails.
async fn prepare(app: &Arc<App>, visit: &Visit, headers: &HeaderMap, received: Bytes) -> Prepared {
    if !visit.route.rewrites() || app.stores.is_deleted(&visit.chat) {
        return Prepared::as_received(received, None);
    }
    if headers.contains_key(CONTENT_ENCODING) {
        return Prepared::as_received(received, Some(Fail::Encoding));
    }
    let drop_thinking = headers.get(DROP_THINKING_HEADER).and_then(|value| value.to_str().ok()).map(str::trim) == Some("1");
    let (work_app, chat, body) = (Arc::clone(app), visit.chat.clone(), received.clone());
    let outcome = tokio::task::spawn_blocking(move || rewrite(&body, &work_app.stores, &chat, Options { drop_thinking })).await;
    match outcome {
        Ok(outcome) => Prepared {
            body: outcome.body.map_or(received, Bytes::from),
            counts: outcome.counts,
            fail: outcome.fail,
        },
        Err(error) => {
            eprintln!("lean-context: chat {}: the rewrite task ended: {error}", visit.chat.as_str());
            Prepared::as_received(received, Some(Fail::Task))
        }
    }
}

/// The request class the CLI names, kept to token characters so a header cannot shape the log.
fn class_of(headers: &HeaderMap) -> String {
    let class: String = headers
        .get(REQUEST_CLASS_HEADER)
        .and_then(|value| value.to_str().ok())
        .map(|value| value.chars().filter(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.')).take(CLASS_MAX_CHARS).collect())
        .unwrap_or_default();
    if class.is_empty() { "-".to_owned() } else { class }
}