//! `kvt-window run --plan`: every command the sequence would start, in order. It starts nothing and writes nothing.

use crate::gates::{source_tree, standin_depth, PERPLEXITY_WANTED_DEPTH};
use crate::launch::{Launch, Perplexity, Window};
use crate::qwen;
use crate::run::{Step, SEQUENCE};
use crate::Result;

pub fn print_plan(window: &Window) -> Result<()> {
    println!("# kvt-window run --plan: every command the sequence starts, in order; nothing is started");
    println!("# tier flags: {}", window.tier_flags_source);
    if let Some(drift) = &window.unit_drift {
        println!("# UNIT DRIFT, run refuses: {drift}");
    }
    println!("# text: {} is made from {}", window.text_path().display(), source_tree().display());
    for step in SEQUENCE {
        println!("\n# {}", step.title());
        for line in notes(window, step)? {
            println!("# {line}");
        }
        for launch in commands(window, step) {
            println!("{launch}");
        }
    }
    Ok(())
}

fn commands(window: &Window, step: Step) -> Vec<Launch> {
    match step {
        Step::Baseline => Vec::new(),
        Step::GateStandin => vec![
            window.perplexity(PERPLEXITY_WANTED_DEPTH, Perplexity::CpuTierOff),
            window.perplexity(PERPLEXITY_WANTED_DEPTH, Perplexity::VulkanTierOn),
            window.standin_server(),
        ],
        Step::GateQwen => vec![window.qwen_tier_server(window.tier_context_tokens())],
        Step::Unit => vec![window.unit_start(), window.unit_stop()],
        Step::ChatBuild => vec![window.chat_server(window.chat_context_tokens())],
        Step::TierOff => vec![window.qwen_off_server(window.chat_context_tokens()), window.batched_bench()],
        Step::TierOn => vec![window.qwen_tier_server(window.tier_context_tokens())],
    }
}

fn notes(window: &Window, step: Step) -> Result<Vec<String>> {
    Ok(match step {
        Step::Baseline => vec!["reads /sys/class/drm/card*/device/mem_info_gtt_used and MemAvailable".into()],
        Step::GateStandin => {
            let fit = standin_depth()?;
            vec![
                "a gate: a failure ends the window at once".into(),
                format!("perplexity depth shown is the cap {PERPLEXITY_WANTED_DEPTH}; the run goes shallower to keep 4 GiB free"),
                format!("with the MemAvailable now it would use {}", fit.map_or("no depth (the gate fails)".into(), |d| d.to_string())),
                format!("the server runs at --ctx-size {}; its GTT is read once /health is OK, then it is ended", window.standin_context_tokens()),
            ]
        }
        Step::GateQwen => vec![
            "a gate: a failure ends the window at once; passing both gates prints `kvt-window: gates passed`".into(),
            format!("context {} tokens; /health, GTT and MemAvailable are read, then the server is ended", window.tier_context_tokens()),
        ],
        Step::Unit => vec!["start returns when ExecStartPost (the headroom check) has passed; GTT is read once /health is OK".into()],
        Step::ChatBuild => vec![
            format!("depth steps {:?}, {} tokens written; ended at the first step that is not finite", qwen::CHAT_BUILD_STEPS, qwen::DEPTH_WRITE),
        ],
        Step::TierOff => vec![
            format!("depth steps {:?}, {} tokens written; ended at the first step that is not finite", qwen::TIER_OFF_STEPS, qwen::DEPTH_WRITE),
            "the server is ended before llama-batched-bench starts (1 and 2 sequences)".into(),
        ],
        Step::TierOn => vec![
            format!("depth steps {:?}, {} tokens written, the planted sentence asked for at the last", qwen::TIER_ON_STEPS, qwen::TIER_ON_WRITE),
            format!("context {} tokens; ended at the first step that is not finite", window.tier_context_tokens()),
            "at the end: the comparisons at 65536 and 100000, and the lookahead A/B".into(),
        ],
    })
}
