//! The parsers and the memory arithmetic: the parts that decide what the window starts and what it reads back.

use crate::launch::{exec_start_flags, flag_value};
use crate::memory::{fit_depth, HEADROOM_BYTES};
use crate::report::{bench_rows, perplexity_series};

const UNIT: &str = "[Service]
ExecStart=
ExecStart=/opt/x/llama-server \\
  --model /m/q.gguf --port 8090 \\
  --chat-template-kwargs \"{\\\"reasoning_effort\\\":\\\"off\\\"}\" -ot a=CPU
ExecStartPost=/usr/local/bin/llama-chat-headroom
";

#[test]
fn exec_start_joins_continuations_unquotes_and_drops_the_program() {
    let flags = exec_start_flags(UNIT).expect("an ExecStart");
    assert_eq!(flags[0], "--model");
    assert_eq!(flag_value(&flags, &["--port"]), Some("8090"));
    assert_eq!(flag_value(&flags, &["--chat-template-kwargs"]), Some("{\"reasoning_effort\":\"off\"}"));
    assert_eq!(flag_value(&flags, &["-ot"]), Some("a=CPU"));
}

#[test]
fn an_empty_exec_start_resets_and_a_unit_without_one_has_none() {
    assert!(exec_start_flags("[Service]\nExecStart=/x/a -p 1\nExecStart=\n").is_none());
    assert!(exec_start_flags("[Unit]\nDescription=none").is_none());
}

#[test]
fn perplexity_chunks_are_read_in_order() {
    let output = "run [1]4.1234,[2]4.0987,[3]3.9\nFinal estimate: PPL = 3.9 [end of text]";
    assert_eq!(perplexity_series(output), vec![4.1234, 4.0987, 3.9]);
}

#[test]
fn the_bench_table_becomes_rows() {
    let table = "|    PP |    TG |    B |   N_KV |\n|-------|-------|------|--------|\n |   512 |    32 |    1 |    544 |\n";
    let rows = bench_rows(table);
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0]["N_KV"], 544.0);
}

#[test]
fn depth_goes_shallower_to_keep_four_gib_free() {
    let gib = 1u64 << 30;
    let fits = fit_depth(HEADROOM_BYTES + 3 * gib, gib, 1 << 20, 1 << 20, 1024);
    assert_eq!(fits, Some(2048));
    assert_eq!(fit_depth(HEADROOM_BYTES + gib, 2 * gib, 1 << 20, 1 << 20, 1024), None);
    assert_eq!(fit_depth(gib, 0, 1 << 20, 1 << 20, 1024), None);
}
