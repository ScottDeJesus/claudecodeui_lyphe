//! The answers the service gives itself, as text or as JSON with its keys in a fixed order.

use axum::body::Body;
use axum::http::header::CONTENT_TYPE;
use axum::http::{HeaderValue, StatusCode};
use axum::response::Response;
use serde::Serialize;

pub fn plain(status: StatusCode, text: &'static str) -> Response {
    let mut response = Response::new(Body::from(text));
    *response.status_mut() = status;
    response.headers_mut().insert(CONTENT_TYPE, HeaderValue::from_static("text/plain; charset=utf-8"));
    response
}

/// `value` as a 200 JSON answer; its fields go out in the order its struct declares them.
pub fn json<T: Serialize>(value: &T) -> Response {
    match serde_json::to_string(value) {
        Ok(body) => {
            let mut response = Response::new(Body::from(body));
            response.headers_mut().insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
            response
        }
        Err(error) => {
            eprintln!("lean-context: an answer could not be written as JSON: {error}");
            plain(StatusCode::INTERNAL_SERVER_ERROR, "lean-context: answer unavailable")
        }
    }
}

/// A JSON answer already written out, with the status it carries.
pub fn json_text(status: StatusCode, body: String) -> Response {
    let mut response = Response::new(Body::from(body));
    *response.status_mut() = status;
    response.headers_mut().insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
    response
}

/// 202 with no body: the answer to a JSON-RPC notification.
pub fn accepted() -> Response {
    let mut response = Response::new(Body::empty());
    *response.status_mut() = StatusCode::ACCEPTED;
    response
}

#[derive(Serialize)]
pub struct Health<'a> {
    pub service: &'static str,
    pub version: &'static str,
    pub upstreams: &'a [String],
}

#[derive(Serialize)]
pub struct StatsAnswer {
    pub keys: u64,
    pub freed_chars: u64,
    pub freed_tokens: u64,
}

#[derive(Serialize)]
pub struct DeleteAnswer {
    pub deleted: bool,
}