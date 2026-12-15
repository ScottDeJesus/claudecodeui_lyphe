//! lean-context: the service on the wire between a Lean chat's CLI and the model server. It keeps a chat's finished
//! turns lean by swapping their recorded tool calls for stored short forms. The contract is in MANUAL.md beside
//! this crate.

mod mcp;
mod proxy;
mod shortform;
mod store;
mod turns;

use std::net::SocketAddr;
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;

use axum::extract::{DefaultBodyLimit, Request, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Json, Response};
use axum::routing::{any, delete, get, post};
use axum::Router;
use serde::Serialize;

use crate::store::Stores;

const USAGE: &str = "usage: lean-context serve --listen <ip:port> --store-dir <dir>";

pub struct AppState {
    pub client: reqwest::Client,
    pub stores: Arc<Stores>,
    pub mcp: mcp::McpServers,
}

struct ServeArgs {
    listen: SocketAddr,
    store_dir: PathBuf,
}

#[derive(Serialize)]
struct Health {
    ok: bool,
    version: &'static str,
}

#[tokio::main]
async fn main() -> ExitCode {
    let args = match parse_args(std::env::args().skip(1)) {
        Ok(args) => args,
        Err(problem) => {
            eprintln!("lean-context: {problem}\n{USAGE}");
            return ExitCode::from(2);
        }
    };
    match serve(args).await {
        Ok(()) => ExitCode::SUCCESS,
        Err(problem) => {
            eprintln!("lean-context: {problem}");
            ExitCode::FAILURE
        }
    }
}

fn parse_args(mut args: impl Iterator<Item = String>) -> Result<ServeArgs, String> {
    if args.next().as_deref() != Some("serve") {
        return Err("the only command is serve".to_owned());
    }
    let (mut listen, mut store_dir) = (None, None);
    while let Some(flag) = args.next() {
        let value = args.next().ok_or_else(|| format!("{flag} needs a value"))?;
        match flag.as_str() {
            "--listen" => listen = Some(value.parse::<SocketAddr>().map_err(|error| format!("--listen {value}: {error}"))?),
            "--store-dir" => store_dir = Some(PathBuf::from(value)),
            other => return Err(format!("unknown flag {other}")),
        }
    }
    Ok(ServeArgs {
        listen: listen.ok_or("--listen is required")?,
        store_dir: store_dir.ok_or("--store-dir is required")?,
    })
}

async fn serve(args: ServeArgs) -> Result<(), String> {
    let stores = Arc::new(
        Stores::open_dir(args.store_dir.clone())
            .map_err(|error| format!("store directory {}: {error}", args.store_dir.display()))?,
    );
    // No timeout of any kind (operator, 2026-12-12), and no system proxy: the upstream is always a loopback server.
    let client = reqwest::Client::builder().no_proxy().build().map_err(|error| format!("http client: {error}"))?;
    let mcp = mcp::McpServers::new(Arc::clone(&stores));
    let state = Arc::new(AppState { client, stores, mcp });
    let listener = tokio::net::TcpListener::bind(args.listen)
        .await
        .map_err(|error| format!("listen on {}: {error}", args.listen))?;
    println!(
        "lean-context {} listening on {} with stores in {}",
        env!("CARGO_PKG_VERSION"),
        args.listen,
        args.store_dir.display()
    );
    axum::serve(listener, router(state)).await.map_err(|error| format!("serve: {error}"))
}

fn router(state: Arc<AppState>) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/c/{chat}", delete(delete_chat))
        .route("/c/{chat}/v1/messages", post(proxy::messages).fallback(proxy::unchanged))
        .route("/c/{chat}/v1/messages/count_tokens", post(proxy::messages).fallback(proxy::unchanged))
        .route("/c/{chat}/mcp", any(mcp::serve))
        .route("/c/{chat}/{*rest}", any(proxy::unchanged))
        .layer(DefaultBodyLimit::max(proxy::BODY_LIMIT_BYTES))
        .with_state(state)
}

async fn health() -> Json<Health> {
    Json(Health { ok: true, version: env!("CARGO_PKG_VERSION") })
}

/// DELETE /c/{chat}: drops the chat's MCP sessions, closes its store and unlinks its three files; 204 also when
/// there was no store.
async fn delete_chat(State(state): State<Arc<AppState>>, request: Request) -> Response {
    let chat = match proxy::chat_in_path(request.uri().path()) {
        Ok((chat, _)) => chat,
        Err(refusal) => return refusal,
    };
    state.mcp.forget(&chat);
    let chat_name = chat.as_str().to_owned();
    match tokio::task::spawn_blocking(move || state.stores.delete(&chat)).await {
        Ok(Ok(())) => StatusCode::NO_CONTENT.into_response(),
        Ok(Err(error)) => {
            let problem = format!("lean-context: the store of chat {chat_name} could not be removed: {error}\n");
            (StatusCode::INTERNAL_SERVER_ERROR, problem).into_response()
        }
        Err(error) => (StatusCode::INTERNAL_SERVER_ERROR, format!("lean-context: delete did not finish: {error}\n")).into_response(),
    }
}
