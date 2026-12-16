//! The parsers, the gates' arithmetic, the results rotation, the comparisons and the stop at a value that is not a
//! number: the parts that decide what the window starts, reads back and keeps.

use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::thread;

use serde_json::{json, Value};

use crate::compare::{comparisons, Observed, Server};
use crate::depth::{self, first_token_top10, Needle, StepRecord, TopToken};
use crate::gates::PerplexityVerdict;
use crate::lookahead;
use crate::measure::steps_within;
use crate::memory::{fit_depth, HEADROOM_BYTES};
use crate::report::{bench_rows, move_results_aside, perplexity_series};
use crate::server::Http;
use crate::unitfile::{exec_start_flags, flag_value};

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
fn perplexity_chunks_are_read_in_order_and_a_nan_stays_a_value() {
    let output = "run [1]4.1234,[2]4.0987,[3]3.9\nFinal estimate: PPL = 3.9 [end of text]";
    assert_eq!(perplexity_series(output), vec![4.1234, 4.0987, 3.9]);
    let broken = perplexity_series("[1]4.1,[2]-nan,[3]3.9");
    assert_eq!(broken.len(), 3);
    assert!(broken[1].is_nan());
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

#[test]
fn steps_deeper_than_the_context_leave_room_for_the_written_tokens() {
    assert_eq!(steps_within(&[65_536, 100_000, 131_072], 131_072, 64), vec![65_536, 100_000]);
    assert_eq!(steps_within(&[65_536], 65_000, 64), Vec::<usize>::new());
}

#[test]
fn a_first_token_is_finite_only_when_every_probability_is_a_number() {
    let numbers = json!({"top_logprobs": [{"token": "a", "logprob": -0.5}, {"token": "b", "logprob": -1.5}]});
    assert!(first_token_top10(&numbers).is_finite());
    let one_null = json!({"top_logprobs": [{"token": "a", "logprob": -0.5}, {"token": "b", "logprob": null}]});
    assert!(!first_token_top10(&one_null).is_finite());
    let all_null = json!({"probs": [{"tok_str": "a", "prob": null}]});
    assert!(!first_token_top10(&all_null).is_finite());
    assert!(!first_token_top10(&json!({"top_logprobs": []})).is_finite());
    assert!(!first_token_top10(&json!({})).is_finite());
}

#[test]
fn the_stand_in_gate_wants_finite_values_within_a_thousandth() {
    assert!(PerplexityVerdict::judge(&[4.0, 3.5], &[4.0, 3.5004]).passes());
    assert!(!PerplexityVerdict::judge(&[4.0, 3.5], &[4.0, 3.6]).passes());
    assert!(!PerplexityVerdict::judge(&[4.0, 3.5], &[4.0]).passes());
    assert!(!PerplexityVerdict::judge(&[4.0, 3.5], &[4.0, f64::NAN]).passes());
    assert!(!PerplexityVerdict::judge(&[], &[]).passes());
}

fn scratch_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("kvt-window-{name}-{}", std::process::id()));
    fs::create_dir(&dir).expect("a fresh scratch folder");
    dir
}

#[test]
fn an_earlier_results_file_is_moved_to_the_next_free_run_number() {
    let dir = scratch_dir("rotate");
    assert_eq!(move_results_aside(&dir).expect("nothing to move"), None);
    fs::write(dir.join("results.jsonl"), "first").expect("write");
    assert_eq!(move_results_aside(&dir).expect("moved"), Some(dir.join("results-run1.jsonl")));
    fs::write(dir.join("results.jsonl"), "second").expect("write");
    assert_eq!(move_results_aside(&dir).expect("moved"), Some(dir.join("results-run2.jsonl")));
    assert_eq!(fs::read_to_string(dir.join("results-run1.jsonl")).expect("run 1"), "first");
    assert_eq!(fs::read_to_string(dir.join("results-run2.jsonl")).expect("run 2"), "second");
    assert!(!dir.join("results.jsonl").exists());
    for name in ["results-run1.jsonl", "results-run2.jsonl"] {
        fs::remove_file(dir.join(name)).expect("remove");
    }
    fs::remove_dir(&dir).expect("remove the empty folder");
}

fn record(tokens: usize, finite: bool, top: &[(&str, f64)], written: &[i64]) -> StepRecord {
    StepRecord {
        tokens,
        read_tps: 1.0,
        write_tps: 1.0,
        finite,
        top10: top.iter().map(|(token, prob)| TopToken { id: None, token: token.to_string(), prob: *prob }).collect(),
        written: written.to_vec(),
        text: String::new(),
        asked_needle: false,
        unreadable_first_entry: None,
    }
}

fn seen(server: Server, record: StepRecord) -> Observed {
    Observed { server, record, stats: None }
}

#[test]
fn servers_are_compared_where_both_are_finite_with_tier_on_against_llama_chat_first() {
    let top = [("a", 0.60), ("b", 0.30)];
    let near = [("a", 0.62), ("b", 0.29)];
    let observed = vec![
        seen(Server::ChatBuild, record(65_536, true, &top, &[1, 2, 3, 4])),
        seen(Server::TierOff, record(65_536, true, &top, &[1, 2, 3, 4])),
        seen(Server::TierOn, record(65_536, true, &near, &[1, 2, 3, 9])),
        seen(Server::ChatBuild, record(100_000, true, &top, &[1])),
        seen(Server::TierOff, record(100_000, false, &[], &[7])),
        seen(Server::TierOn, record(100_000, true, &top, &[1])),
    ];
    let found = comparisons(&observed);
    assert_eq!(found.len(), 6);
    assert_eq!(found[0]["pair"], "new build, tier on vs llama-chat's build");
    assert_eq!(found[0]["greedy_agreeing"], 3);
    assert_eq!(found[0]["top10_within_gate"], true);
    let skipped: Vec<&Value> = found.iter().filter(|line| line["skipped"].is_string()).collect();
    assert_eq!(skipped.len(), 2);
    assert!(skipped.iter().all(|line| line["tokens"] == 100_000));
}

#[test]
fn a_step_that_carried_the_question_is_not_compared() {
    let top = [("a", 0.6)];
    let mut asked = record(65_536, true, &top, &[1]);
    asked.asked_needle = true;
    let observed = vec![seen(Server::TierOn, asked), seen(Server::ChatBuild, record(65_536, true, &top, &[1]))];
    let found = comparisons(&observed);
    assert_eq!(found.len(), 1);
    assert!(found[0]["skipped"].as_str().expect("a reason").contains("carried the question"));
}

#[test]
fn the_faster_lookahead_mode_is_read_from_the_deepest_finite_step() {
    let stats = |off_tokens: u64, off_ms: f64, on_tokens: u64, on_ms: f64| {
        json!({"steps": {"off": {"tokens": off_tokens, "ms_per_token": off_ms}, "on": {"tokens": on_tokens, "ms_per_token": on_ms}}})
    };
    let step = |tokens: usize, stats: Value| Observed { server: Server::TierOn, record: record(tokens, true, &[("a", 0.5)], &[1]), stats: Some(stats) };
    let observed = vec![
        step(65_536, stats(100, 10.0, 100, 8.0)),
        step(100_000, stats(200, 12.0, 200, 9.0)),
    ];
    let summary = lookahead::summary(&observed).expect("a summary");
    assert_eq!(summary["tokens"], 100_000);
    assert_eq!(summary["basis"], "step");
    assert_eq!(summary["faster"], "on");
    assert_eq!(summary["off_ms_per_token"], 14.0);
    assert_eq!(summary["on_ms_per_token"], 10.0);
    assert!(lookahead::summary(&[]).is_none());
}

/// A llama-server stand-in on loopback: /tokenize answers 8 tokens; the second /completion answer has a null probability.
fn fake_llama_server(completions: Arc<AtomicUsize>) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").expect("a free loopback port");
    let base = format!("http://{}", listener.local_addr().expect("an address"));
    thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let _ = answer(stream, &completions);
        }
    });
    base
}

fn answer(mut stream: TcpStream, completions: &AtomicUsize) -> std::io::Result<()> {
    let mut reader = BufReader::new(stream.try_clone()?);
    let mut request_line = String::new();
    reader.read_line(&mut request_line)?;
    let mut content_length = 0;
    loop {
        let mut header = String::new();
        reader.read_line(&mut header)?;
        if header.trim().is_empty() {
            break;
        }
        if let Some(value) = header.to_ascii_lowercase().strip_prefix("content-length:") {
            content_length = value.trim().parse().unwrap_or(0);
        }
    }
    let mut body = vec![0; content_length];
    reader.read_exact(&mut body)?;
    let reply = if request_line.contains("/tokenize") {
        json!({"tokens": (1..=8).collect::<Vec<i64>>()})
    } else {
        let nth = completions.fetch_add(1, Ordering::SeqCst);
        let logprob = if nth == 1 { Value::Null } else { json!(-0.5) };
        json!({
            "content": "x", "tokens": [5], "timings": {"prompt_per_second": 1.0, "predicted_per_second": 2.0},
            "completion_probabilities": [{"id": 5, "token": "a", "top_logprobs": [{"id": 5, "token": "a", "logprob": logprob}]}],
        })
    };
    let text = reply.to_string();
    write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{text}", text.len())
}

#[test]
fn a_server_is_left_at_its_first_step_that_is_not_finite() {
    let completions = Arc::new(AtomicUsize::new(0));
    let base = fake_llama_server(completions.clone());
    let http = Http::patient();
    let prompts = depth::prepare(&http, &base, "text", Needle::Absent).expect("the stand-in tokenizes");
    let mut landed = Vec::new();
    depth::measure(&http, &base, &prompts, &[2, 4, 6], 4, Needle::Absent, &mut |record| {
        landed.push((record.tokens, record.finite));
        Ok(())
    })
    .expect("the steps run");
    assert_eq!(landed, vec![(2, true), (4, false)]);
    assert_eq!(completions.load(Ordering::SeqCst), 2, "no request is made for the step after the broken one");
}
