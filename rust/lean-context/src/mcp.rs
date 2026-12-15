//! The lean MCP server at /c/{chat}/mcp: fetch and search, the two tools through which the model reads back what a
//! short form stands for. Each chat gets its own rmcp streamable-HTTP service on its first MCP request, so every
//! request acts on that chat's store, and loses it, sessions and all, at the chat's delete. Nothing here writes a
//! store or calls a model. The tools are the child modules fetch and search; the contract is in MANUAL.md.

mod fetch;
mod search;

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use axum::extract::{Request, State};
use axum::response::{IntoResponse, Response};
use rmcp::model::{
    CallToolRequestParams, CallToolResponse, CallToolResult, ContentBlock, Implementation, JsonObject, ListToolsResult,
    PaginatedRequestParams, ServerCapabilities, ServerConfig,
};
use rmcp::service::RequestContext;
use rmcp::transport::streamable_http_server::session::local::LocalSessionManager;
use rmcp::transport::streamable_http_server::{StreamableHttpServerConfig, StreamableHttpService};
use rmcp::{ErrorData as McpError, RoleServer, ServerHandler};
use serde_json::Value;

use crate::store::{lock, ChatId, Stores};
use crate::{proxy, AppState};

const SERVER_NAME: &str = "lean";

/// What the CLI puts before the model: the four things it needs to use the two tools.
const INSTRUCTIONS: &str = "Earlier turns of this chat are kept lean: their long tool results and long input values \
are kept in this chat's store, and short forms travel in their place. [lean k7] ... stands for a tool result kept in \
this chat's store, and [lean k7 · N chars] for a long input value kept there. fetch with the key (k7) returns the \
original call and its result, and from_line and max_lines read part of it. search finds keys by words.";

type LeanService = StreamableHttpService<LeanServer, LocalSessionManager>;
/// A tool's answer: a blocking read of one chat's store.
type ToolAnswer = fn(&Stores, &ChatId, &JsonObject) -> CallToolResult;

/// Every chat's MCP service, made on the chat's first MCP request and dropped, with its sessions, at the chat's delete.
pub struct McpServers {
    stores: Arc<Stores>,
    chats: Mutex<HashMap<String, LeanService>>,
}

impl McpServers {
    pub fn new(stores: Arc<Stores>) -> Self {
        Self { stores, chats: Mutex::new(HashMap::new()) }
    }

    /// Drops the chat's service and every MCP session open on it.
    pub fn forget(&self, chat: &ChatId) {
        lock(&self.chats).remove(chat.as_str());
    }

    fn service(&self, chat: &ChatId) -> LeanService {
        let mut chats = lock(&self.chats);
        let service = chats.entry(chat.as_str().to_owned()).or_insert_with(|| new_service(chat.clone(), Arc::clone(&self.stores)));
        service.clone()
    }
}

/// /c/{chat}/mcp: MCP over streamable HTTP, every request acting on that chat's store.
pub async fn serve(State(state): State<Arc<AppState>>, request: Request) -> Response {
    let chat = match proxy::chat_in_path(request.uri().path()) {
        Ok((chat, _)) => chat,
        Err(refusal) => return refusal,
    };
    let service = state.mcp.service(&chat);
    service.handle(request).await.into_response()
}

fn new_service(chat: ChatId, stores: Arc<Stores>) -> LeanService {
    // Event driven, no timers (operator, 2026-10-06): a session lives until the chat's delete or a restart, never
    // expires idle, and its stream carries no keep-alive ping.
    let mut sessions = LocalSessionManager::default();
    sessions.session_config.keep_alive = None;
    sessions.session_config.init_timeout = None;
    let config = StreamableHttpServerConfig::default().with_sse_keep_alive(None);
    let factory = move || Ok(LeanServer { chat: chat.clone(), stores: Arc::clone(&stores) });
    StreamableHttpService::new(factory, Arc::new(sessions), config)
}

/// One MCP session's server: the two tools over one chat's store.
#[derive(Clone)]
pub struct LeanServer {
    chat: ChatId,
    stores: Arc<Stores>,
}

impl ServerHandler for LeanServer {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build())
            .with_server_info(Implementation::new(SERVER_NAME, env!("CARGO_PKG_VERSION")))
            .with_instructions(INSTRUCTIONS)
    }

    async fn list_tools(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: RequestContext<RoleServer>,
    ) -> Result<ListToolsResult, McpError> {
        let mut page = ListToolsResult::default();
        page.tools = vec![fetch::tool(), search::tool()];
        Ok(page)
    }

    async fn call_tool(
        &self,
        request: CallToolRequestParams,
        _context: RequestContext<RoleServer>,
    ) -> Result<CallToolResponse, McpError> {
        let answer: ToolAnswer = match &*request.name {
            fetch::NAME => fetch::answer,
            search::NAME => search::answer,
            other => return Err(McpError::invalid_params(format!("lean has no tool {other}; its tools are fetch and search"), None)),
        };
        let arguments = request.arguments.unwrap_or_default();
        let (chat, stores) = (self.chat.clone(), Arc::clone(&self.stores));
        // SQLite and the store's lock block, so the read runs off the async workers, as the proxy's rewrite does.
        let result = tokio::task::spawn_blocking(move || answer(&stores, &chat, &arguments))
            .await
            .map_err(|error| McpError::internal_error(format!("the store read did not finish: {error}"), None))?;
        Ok(result.into())
    }
}

/// An optional integer argument of 1 or more. A model may send it as a string of digits; that is read too.
fn whole_number(arguments: &JsonObject, name: &str) -> Result<Option<usize>, String> {
    let Some(value) = arguments.get(name).filter(|value| !value.is_null()) else { return Ok(None) };
    let number = value.as_u64().or_else(|| value.as_str().and_then(|text| text.trim().parse().ok()));
    number
        .and_then(|number| usize::try_from(number).ok())
        .filter(|number| *number >= 1)
        .map(Some)
        .ok_or_else(|| format!("{name} must be an integer of 1 or more, not {value}"))
}

/// Every run of whitespace, newlines included, as one space: a header or a hit is one line.
fn one_line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// A tool's error result: the model reads the problem and can ask again.
fn refusal(problem: String) -> CallToolResult {
    CallToolResult::error(vec![ContentBlock::text(problem)])
}

/// A json! object literal as the JsonObject a tool's input schema is.
fn json_object(literal: Value) -> JsonObject {
    match literal {
        Value::Object(fields) => fields,
        other => unreachable!("a tool's input schema is written as a JSON object, not {other}"),
    }
}
