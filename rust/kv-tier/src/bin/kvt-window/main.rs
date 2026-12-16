//! kvt-window: the driver that takes a llama-server to depth and runs the measured window.
//!
//! kvt-window depth --base URL --text FILE --steps N,N,... [--write 64] [--needle]
//! kvt-window run --out DIR [--plan]
//! kvt-window table RESULTS.jsonl

mod compare;
mod depth;
mod gates;
mod launch;
mod lookahead;
mod measure;
mod memory;
mod plan;
mod qwen;
mod report;
mod run;
mod server;
mod source;
mod table;
#[cfg(test)]
mod tests;
mod unitfile;

use std::collections::HashMap;
use std::process::ExitCode;

pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

const USAGE: &str = "usage:
  kvt-window depth --base URL --text FILE --steps N,N,... [--write 64] [--needle]
  kvt-window run --out DIR [--plan]
  kvt-window table RESULTS.jsonl";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match dispatch(&args) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("kvt-window: {error}");
            ExitCode::FAILURE
        }
    }
}

fn dispatch(args: &[String]) -> Result<()> {
    let (command, rest) = args.split_first().ok_or(USAGE)?;
    match command.as_str() {
        "depth" => depth::run_cli(rest),
        "run" => run::run_cli(rest),
        "table" => table::table_cli(rest),
        _ => Err(USAGE.into()),
    }
}

/// Flags of the form `--name value` and bare `--name`; anything else is refused.
pub fn parse_flags(args: &[String], valued: &[&str], boolean: &[&str]) -> Result<HashMap<String, String>> {
    let mut found = HashMap::new();
    let mut remaining = args.iter();
    while let Some(arg) = remaining.next() {
        if boolean.contains(&arg.as_str()) {
            found.insert(arg.clone(), String::new());
        } else if valued.contains(&arg.as_str()) {
            let value = remaining.next().ok_or_else(|| format!("{arg} needs a value"))?;
            found.insert(arg.clone(), value.clone());
        } else {
            return Err(format!("unknown argument {arg}\n{USAGE}").into());
        }
    }
    Ok(found)
}

pub fn required<'a>(flags: &'a HashMap<String, String>, name: &str) -> Result<&'a str> {
    match flags.get(name) {
        Some(value) => Ok(value),
        None => Err(format!("{name} is required\n{USAGE}").into()),
    }
}
