//! What the process is told by its environment (read once, at start) and the numbers the rewrite works to.

use std::net::SocketAddr;
use std::path::PathBuf;

/// An input string is heavy past this many characters (a character is a Unicode scalar value).
pub const HEAVY_INPUT_CHARS: usize = 200;
/// A tool result, and a notice's report, is heavy past this many characters.
pub const HEAVY_RESULT_CHARS: usize = 240;
/// The longest answer the fetch tool returns.
pub const FETCH_MAX_CHARS: usize = 40_000;
/// Tokens are estimated from characters at this ratio, for the stats route.
pub const CHARS_PER_TOKEN: u64 = 3;

/// Tools of the `lean` MCP server are never compacted: their results are already the store's own words.
pub const LEAN_TOOL_PREFIX: &str = "mcp__lean__";
pub const FETCH_TOOL: &str = "mcp__lean__fetch";

const DEFAULT_ADDR: &str = "127.0.0.1:18470";
const DEFAULT_UPSTREAM: &str = "https://api.anthropic.com";
const DEFAULT_STORE_SUBDIR: &str = ".cloudcli/lean-context";

pub struct Config {
    pub addr: SocketAddr,
    pub upstreams: Vec<String>,
    pub store_dir: PathBuf,
}

impl Config {
    /// An `Err` is the one line the process prints before it exits 2.
    pub fn from_env() -> Result<Config, String> {
        Ok(Config {
            addr: read_addr()?,
            upstreams: read_upstreams()?,
            store_dir: read_store_dir()?,
        })
    }

    /// The origin a request goes to: the first when none was named, the named one when the list holds it.
    pub fn pick_upstream(&self, requested: Option<&str>) -> Option<&str> {
        match requested {
            None => self.upstreams.first().map(String::as_str),
            Some(origin) => {
                let origin = origin.trim().trim_end_matches('/');
                self.upstreams.iter().map(String::as_str).find(|allowed| *allowed == origin)
            }
        }
    }
}

fn read_addr() -> Result<SocketAddr, String> {
    let text = env_or("LEAN_CONTEXT_ADDR", DEFAULT_ADDR);
    let addr: SocketAddr = text
        .parse()
        .map_err(|_| format!("lean-context: LEAN_CONTEXT_ADDR is not an address: {text}"))?;
    if !addr.ip().is_loopback() {
        return Err(format!("lean-context: LEAN_CONTEXT_ADDR must be a loopback address, not {addr}"));
    }
    Ok(addr)
}

fn read_upstreams() -> Result<Vec<String>, String> {
    let text = env_or("LEAN_CONTEXT_UPSTREAMS", DEFAULT_UPSTREAM);
    let mut upstreams = Vec::new();
    for entry in text.split(',').map(|entry| entry.trim().trim_end_matches('/')).filter(|entry| !entry.is_empty()) {
        if !(entry.starts_with("http://") || entry.starts_with("https://")) {
            return Err(format!("lean-context: LEAN_CONTEXT_UPSTREAMS entry is not an http(s) origin: {entry}"));
        }
        upstreams.push(entry.to_owned());
    }
    if upstreams.is_empty() {
        return Err("lean-context: LEAN_CONTEXT_UPSTREAMS names no origin".to_owned());
    }
    Ok(upstreams)
}

fn read_store_dir() -> Result<PathBuf, String> {
    if let Some(dir) = non_empty_env("LEAN_CONTEXT_STORE_DIR") {
        return Ok(PathBuf::from(dir));
    }
    let home = non_empty_env("HOME")
        .ok_or_else(|| "lean-context: neither LEAN_CONTEXT_STORE_DIR nor HOME is set".to_owned())?;
    Ok(PathBuf::from(home).join(DEFAULT_STORE_SUBDIR))
}

fn env_or(name: &str, default: &str) -> String {
    non_empty_env(name).unwrap_or_else(|| default.to_owned())
}

fn non_empty_env(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|value| !value.trim().is_empty())
}