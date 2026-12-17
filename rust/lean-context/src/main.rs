//! lean-context: the local service that keeps a Lean chat's finished turns short in what its model is sent.
//! Its routes, texts, store and log line are written out in the lean-context-mode design.

mod app;
mod compact;
mod config;
mod fail;
mod fetch;
mod hash;
mod heavy;
mod logline;
mod mcp;
mod notice;
mod proxy;
mod recall;
mod reply;
mod respond;
mod rewrite;
mod routes;
mod scan;
mod search;
mod short;
mod splice;
mod store;
mod stores;
mod swap;
mod tool;
mod usage;

use std::process::ExitCode;
use std::sync::Arc;

use axum::Router;
use tokio::net::TcpListener;

use crate::app::App;
use crate::config::Config;

/// Files the service makes are for its own user alone, whatever mode a library asks for.
const PRIVATE_UMASK: libc::mode_t = 0o077;

#[tokio::main]
async fn main() -> ExitCode {
    let config = match Config::from_env() {
        Ok(config) => config,
        Err(line) => {
            eprintln!("{line}");
            return ExitCode::from(2);
        }
    };
    set_private_umask();
    let addr = config.addr;
    let app = match App::new(config) {
        Ok(app) => Arc::new(app),
        Err(line) => {
            eprintln!("{line}");
            return ExitCode::FAILURE;
        }
    };
    let listener = match TcpListener::bind(addr).await {
        Ok(listener) => listener,
        Err(error) => {
            eprintln!("lean-context: cannot listen on {addr}: {error}");
            return ExitCode::FAILURE;
        }
    };
    eprintln!("lean-context {} listening on {addr}", env!("CARGO_PKG_VERSION"));
    let router = Router::new().fallback(routes::handle).with_state(app);
    match axum::serve(listener, router).await {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("lean-context: the server stopped: {error}");
            ExitCode::FAILURE
        }
    }
}

fn set_private_umask() {
    // SAFETY: umask only changes the process's file-creation mask; it reads and writes no memory.
    unsafe {
        libc::umask(PRIVATE_UMASK);
    }
}