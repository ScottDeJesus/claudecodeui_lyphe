//! The `lean` MCP server: stateless JSON-RPC 2.0 over POST, every reply `application/json`, no session.

use axum::http::StatusCode;
use axum::response::Response;
use serde_json::{json, Value};

use crate::respond::{accepted, json_text};
use crate::short::clip;
use crate::stores::{ChatId, Stores};
use crate::tool::{Args, ToolResult};
use crate::{fetch, search};

const SERVER_NAME: &str = "lean";
const INSTRUCTIONS: &str = "Earlier turns of this chat are kept lean. While a turn runs, every tool result and input in it is whole, a fetch result included, exactly as the tool returned it, and your answers in that turn were written from the whole content. Only after a turn ends are its long tool results and long input values moved to this chat's store, with short forms left in their place, so a short form in an earlier turn is not what you saw then and your earlier answers stand. [lean k7] ... stands for a tool result kept in this chat's store, and [lean k7 · N chars] for a long input value kept there. fetch with the key (k7) returns the original call and its result, and from_line and max_lines read part of it; fetch only when you need the content again, not to re-check an earlier answer. search finds keys by words. A [lean k7] line inside a task notification stands for a background agent's report kept in the store the same way.";
const FETCH_DESCRIPTION: &str = "Return the original call and result kept in this chat's store for a key such as k7. from_line and max_lines read part of it.";
const SEARCH_DESCRIPTION: &str = "Find keys by words: one line per key whose text contains the query.";
const ECHO_MAX_CHARS: usize = 64;

const PARSE_ERROR: i64 = -32700;
const INVALID_REQUEST: i64 = -32600;
const METHOD_NOT_FOUND: i64 = -32601;
const INVALID_PARAMS: i64 = -32602;
const INTERNAL_ERROR: i64 = -32603;

/// What goes back to the caller: a status and, except for a notification, a JSON body.
pub struct Reply {
    pub status: StatusCode,
    pub body: Option<String>,
}

impl Reply {
    pub fn into_response(self) -> Response {
        match self.body {
            Some(body) => json_text(self.status, body),
            None => accepted(),
        }
    }

    fn result(id: &Value, result: Value) -> Reply {
        let body = json!({"jsonrpc": "2.0", "id": id, "result": result});
        Reply { status: StatusCode::OK, body: Some(body.to_string()) }
    }

    fn error(status: StatusCode, id: &Value, code: i64, message: &str) -> Reply {
        let body = json!({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}});
        Reply { status, body: Some(body.to_string()) }
    }
}

/// Answers one JSON-RPC message for a chat. Blocking: the store is read here.
pub fn answer(stores: &Stores, chat: &ChatId, received: &[u8]) -> Reply {
    let Ok(message) = serde_json::from_slice::<Value>(received) else {
        return Reply::error(StatusCode::BAD_REQUEST, &Value::Null, PARSE_ERROR, "parse error");
    };
    let Some(object) = message.as_object() else {
        return Reply::error(StatusCode::BAD_REQUEST, &Value::Null, INVALID_REQUEST, "a request is one JSON object");
    };
    let Some(id) = object.get("id") else {
        return Reply { status: StatusCode::ACCEPTED, body: None };
    };
    let Some(method) = object.get("method").and_then(Value::as_str) else {
        return Reply::error(StatusCode::OK, id, INVALID_REQUEST, "a request names its method");
    };
    let params = object.get("params");
    match method {
        "initialize" => initialize(id, params),
        "ping" => Reply::result(id, json!({})),
        "tools/list" => Reply::result(id, tools()),
        "tools/call" => call(stores, chat, id, params),
        other => Reply::error(StatusCode::OK, id, METHOD_NOT_FOUND, &format!("method not found: {}", clip(other, ECHO_MAX_CHARS))),
    }
}

fn initialize(id: &Value, params: Option<&Value>) -> Reply {
    let Some(asked) = params.and_then(|params| params.get("protocolVersion")).and_then(Value::as_str) else {
        return Reply::error(StatusCode::OK, id, INVALID_PARAMS, "initialize needs a protocolVersion");
    };
    Reply::result(
        id,
        json!({
            "protocolVersion": asked,
            "capabilities": {"tools": {}},
            "serverInfo": {"name": SERVER_NAME, "version": env!("CARGO_PKG_VERSION")},
            "instructions": INSTRUCTIONS,
        }),
    )
}

fn tools() -> Value {
    json!({"tools": [
        {
            "name": "fetch",
            "description": FETCH_DESCRIPTION,
            "inputSchema": {
                "type": "object",
                "properties": {
                    "key": {"type": "string", "description": "A key such as k7."},
                    "from_line": {"type": "integer", "minimum": 1, "description": "The first line to return, counting from 1."},
                    "max_lines": {"type": "integer", "minimum": 1, "description": "The most lines to return."}
                },
                "required": ["key"]
            }
        },
        {
            "name": "search",
            "description": SEARCH_DESCRIPTION,
            "inputSchema": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Words or a fragment of text to look for."},
                    "limit": {"type": "integer", "minimum": 1, "maximum": 25, "default": 10, "description": "The most keys to list."}
                },
                "required": ["query"]
            }
        }
    ]})
}

fn call(stores: &Stores, chat: &ChatId, id: &Value, params: Option<&Value>) -> Reply {
    let Some(name) = params.and_then(|params| params.get("name")).and_then(Value::as_str) else {
        return Reply::error(StatusCode::OK, id, INVALID_PARAMS, "tools/call needs a tool name");
    };
    let no_arguments = Args::new();
    let args = match params.and_then(|params| params.get("arguments")) {
        None | Some(Value::Null) => &no_arguments,
        Some(Value::Object(args)) => args,
        Some(_) => return Reply::error(StatusCode::OK, id, INVALID_PARAMS, "arguments must be an object"),
    };
    let store = match stores.existing(chat) {
        Ok(store) => store,
        Err(error) => return store_failed(chat, id, &error.to_string()),
    };
    let outcome = match name {
        "fetch" => fetch::run(store.as_deref(), args),
        "search" => search::run(store.as_deref(), args),
        other => return Reply::error(StatusCode::OK, id, INVALID_PARAMS, &format!("unknown tool: {}", clip(other, ECHO_MAX_CHARS))),
    };
    match outcome {
        Ok(result) => Reply::result(id, ToolResult::into_value(result)),
        Err(error) => store_failed(chat, id, &error.to_string()),
    }
}

fn store_failed(chat: &ChatId, id: &Value, cause: &str) -> Reply {
    eprintln!("lean-context: chat {}: store unavailable for a tool call: {cause}", chat.as_str());
    Reply::error(StatusCode::OK, id, INTERNAL_ERROR, "the chat's store is unavailable")
}