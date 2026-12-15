//! `kvt-window run`: the window's sequence, one model process at a time, each result appended as it lands.

use std::env;
use std::path::PathBuf;
use std::process::Command;

use serde_json::{json, Value};

use crate::depth::StepRecord;
use crate::launch::{Launch, Perplexity, Window, SERVER_HOST, SERVER_PORT};
use crate::memory::{self, mib};
use crate::report::{op_summary, perplexity_series, read_log, log_tail, ResultsLog};
use crate::server::{run_command, Http, LlamaServer};
use crate::{parse_flags, qwen, required, source, Result};

/// llama.cpp's source tree under the home folder, the text the patches phase measured on.
const SOURCE_TREE: &str = ".cache/llama-tier/src";
const ROW_LIST_OPS: [&str; 2] = ["TOP_K", "FLASH_ATTN_EXT"];
const PERPLEXITY_WANTED_DEPTH: u64 = 131_072;
const PERPLEXITY_FLOOR_DEPTH: u64 = 8_192;
const PERPLEXITY_RELATIVE_TOLERANCE: f64 = 1e-3;

#[derive(Clone, Copy)]
enum Step {
    Baseline,
    BackendOps,
    Standin,
    QwenTierOff,
    Unit,
    QwenTierOn,
}

const SEQUENCE: [Step; 6] =
    [Step::Baseline, Step::BackendOps, Step::Standin, Step::QwenTierOff, Step::Unit, Step::QwenTierOn];

impl Step {
    fn title(self) -> &'static str {
        match self {
            Step::Baseline => "1-baseline: mem_info_gtt_used with llama-chat gone",
            Step::BackendOps => "2-backend-ops: the row-list top-k and flash attention on Vulkan0",
            Step::Standin => "3-standin: perplexities, CPU against Vulkan0 with the tier, and the GTT at 524288",
            Step::QwenTierOff => "4-qwen-tier-off: depth to 100000, then llama-batched-bench at 1 and 2 sequences",
            Step::Unit => "5-unit: llama-chat-tier started, /health, GTT, stopped",
            Step::QwenTierOn => "6-qwen-tier-on: depth 65536 to 520000, the needle at the last",
        }
    }
}

pub fn run_cli(args: &[String]) -> Result<()> {
    let flags = parse_flags(args, &["--out"], &["--plan"])?;
    let window = Window::load(&PathBuf::from(required(&flags, "--out")?))?;
    if flags.contains_key("--plan") {
        return print_plan(&window);
    }
    refuse_while_chat_runs()?;
    Session::open(window)?.run_all()
}

/// The plan: every command the sequence would start, in order. It starts nothing and writes nothing.
fn print_plan(window: &Window) -> Result<()> {
    println!("# kvt-window run --plan: every command the sequence starts, in order; nothing is started");
    println!("# tier flags: {}", window.tier_flags_source);
    println!("# text: {} is made from {}", window.text_path().display(), source_tree().display());
    for step in SEQUENCE {
        println!("\n# {}", step.title());
        for line in plan_notes(window, step)? {
            println!("# {line}");
        }
        for launch in plan_commands(window, step) {
            println!("{launch}");
        }
    }
    Ok(())
}

fn plan_commands(window: &Window, step: Step) -> Vec<Launch> {
    match step {
        Step::Baseline => Vec::new(),
        Step::BackendOps => ROW_LIST_OPS.iter().map(|op| window.backend_ops(op)).collect(),
        Step::Standin => vec![
            window.perplexity(PERPLEXITY_WANTED_DEPTH, Perplexity::CpuTierOff),
            window.perplexity(PERPLEXITY_WANTED_DEPTH, Perplexity::VulkanTierOn),
            window.standin_server(),
        ],
        Step::QwenTierOff => vec![window.qwen_off_server(window.chat_context_tokens()), window.batched_bench()],
        Step::Unit => vec![window.unit_start(), window.unit_stop()],
        Step::QwenTierOn => vec![window.qwen_tier_server(window.tier_context_tokens())],
    }
}

fn plan_notes(window: &Window, step: Step) -> Result<Vec<String>> {
    Ok(match step {
        Step::Baseline => vec!["reads /sys/class/drm/card*/device/mem_info_gtt_used and MemAvailable".into()],
        Step::BackendOps => vec!["each op's verdict lines go to results.jsonl".into()],
        Step::Standin => {
            let fit = standin_depth()?;
            vec![
                format!("perplexity depth shown is the cap {PERPLEXITY_WANTED_DEPTH}; the run goes shallower to keep 4 GiB free"),
                format!("with the MemAvailable now it would use {}", fit.map_or("no depth (skipped)".into(), |d| d.to_string())),
                "the server's GTT is read once /health is OK, then it is ended".into(),
            ]
        }
        Step::QwenTierOff => vec![
            format!("depth steps {:?}, 32 tokens written; the server is ended before the bench starts", qwen::TIER_OFF_STEPS),
        ],
        Step::Unit => vec!["start returns when ExecStartPost (the headroom check) has passed; GTT is read once /health is OK".into()],
        Step::QwenTierOn => vec![
            format!("depth steps {:?}, {} tokens written, the planted sentence asked for at the last", qwen::TIER_ON_STEPS, qwen::TIER_ON_WRITE),
            format!("context {} tokens", window.tier_context_tokens()),
        ],
    })
}

fn source_tree() -> PathBuf {
    PathBuf::from(env::var("HOME").unwrap_or_default()).join(SOURCE_TREE)
}

fn standin_depth() -> Result<Option<u64>> {
    let available = memory::mem_available_bytes()?;
    Ok(memory::fit_depth(
        available,
        memory::STANDIN_RESIDENT_BYTES,
        memory::PERPLEXITY_BYTES_PER_TOKEN,
        PERPLEXITY_WANTED_DEPTH,
        PERPLEXITY_FLOOR_DEPTH,
    ))
}

/// The window is run by its own unit, which stops llama-chat first; two copies of Qwen never fit.
/// Only a finished state passes: "activating", "reloading" and "deactivating" are a Qwen loading or leaving.
fn refuse_while_chat_runs() -> Result<()> {
    let output = Command::new("systemctl").args(["is-active", "llama-chat.service"]).output()?;
    let state = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if !matches!(state.as_str(), "inactive" | "failed") {
        return Err(format!("llama-chat.service is {state:?}; the window runs under kv-tier-window, which stops it first").into());
    }
    Ok(())
}

pub struct Session {
    pub window: Window,
    pub results: ResultsLog,
    pub http: Http,
    pub baseline_gtt: u64,
    /// What llama-chat's own flags cost the card at 131072, measured in step 4.
    pub chat_gtt_delta: Option<u64>,
    /// Step 4's record at the depth step 6 is compared against.
    pub tier_off_compared: Option<StepRecord>,
}

impl Session {
    fn open(window: Window) -> Result<Session> {
        let results = ResultsLog::open(&window.out)?;
        let base = server_base();
        if Http::quick().status(&format!("{base}/health")).is_some() {
            return Err(format!("something already answers on {base}; one model process at a time").into());
        }
        Ok(Session { window, results, http: Http::patient(), baseline_gtt: 0, chat_gtt_delta: None, tier_off_compared: None })
    }

    pub fn record(&mut self, step: &str, record: Value) -> Result<()> {
        self.results.append(step, record)
    }

    pub fn require_memory(&self, label: &str, needed: u64) -> Result<()> {
        memory::check_start(label, memory::mem_available_bytes()?, needed)
    }

    /// Short checks first, the deepest step last. A step that fails is recorded and the next one still runs.
    fn run_all(mut self) -> Result<()> {
        for step in SEQUENCE {
            let name = step.title().split(':').next().unwrap_or("step");
            eprintln!("kvt-window: {}", step.title());
            let outcome = match step {
                Step::Baseline => self.baseline(),
                Step::BackendOps => self.backend_ops(),
                Step::Standin => self.standin(),
                Step::QwenTierOff => qwen::tier_off(&mut self),
                Step::Unit => qwen::unit(&mut self),
                Step::QwenTierOn => qwen::tier_on(&mut self),
            };
            if let Err(error) = outcome {
                eprintln!("kvt-window: {name} failed: {error}");
                self.record(name, json!({"error": error.to_string()}))?;
            }
        }
        Ok(())
    }

    fn baseline(&mut self) -> Result<()> {
        self.baseline_gtt = memory::gtt_used_bytes()?;
        let available = memory::mem_available_bytes()?;
        self.record("1-baseline", json!({"gtt_mib": mib(self.baseline_gtt), "mem_available_mib": mib(available)}))
    }

    fn backend_ops(&mut self) -> Result<()> {
        for op in ROW_LIST_OPS {
            let finished = run_command(&self.window.backend_ops(op), &self.window.log_dir())?;
            let summary = op_summary(&read_log(&finished.log));
            self.record("2-backend-ops", json!({"op": op, "exit": finished.code, "verdict": summary}))?;
        }
        Ok(())
    }

    fn standin(&mut self) -> Result<()> {
        let text = self.window.text_path();
        if !text.exists() {
            source::concatenate(&source_tree(), &text)?;
        }
        let Some(depth) = standin_depth()? else {
            return self.record("3-standin", json!({"skipped": "MemAvailable cannot hold even the shallowest perplexity and keep 4 GiB free"}));
        };
        let cpu = self.perplexity(depth, Perplexity::CpuTierOff)?;
        let tier = self.perplexity(depth, Perplexity::VulkanTierOn)?;
        let worst = cpu.iter().zip(&tier).map(|(a, b)| (a - b).abs() / a.abs().max(f64::MIN_POSITIVE)).fold(0.0, f64::max);
        let verdict = json!({
            "depth": depth, "cpu": cpu, "vulkan_tier": tier, "chunks_equal_count": cpu.len() == tier.len(),
            "max_relative_difference": worst, "within_tolerance": cpu.len() == tier.len() && worst <= PERPLEXITY_RELATIVE_TOLERANCE,
        });
        self.record("3-standin-perplexity", verdict)?;
        self.standin_gtt()
    }

    fn perplexity(&self, depth: u64, mode: Perplexity) -> Result<Vec<f64>> {
        let finished = run_command(&self.window.perplexity(depth, mode), &self.window.log_dir())?;
        if finished.code != Some(0) {
            return Err(format!("llama-perplexity exited {:?}:\n{}", finished.code, log_tail(&finished.log, 12)).into());
        }
        let series = perplexity_series(&read_log(&finished.log));
        if series.is_empty() {
            return Err(format!("llama-perplexity printed no chunk values:\n{}", log_tail(&finished.log, 12)).into());
        }
        Ok(series)
    }

    /// The stand-in on the card at the tier's full context: the memory the card gives up for it.
    fn standin_gtt(&mut self) -> Result<()> {
        let needed = memory::STANDIN_RESIDENT_BYTES
            + self.window.tier_context_tokens() * memory::TIER_ON_BYTES_PER_TOKEN
            + memory::TIER_POOL_BYTES;
        self.require_memory("standin-server", needed)?;
        let server = LlamaServer::start(&self.window.standin_server(), &self.window.log_dir(), &server_base())?;
        let gtt = memory::gtt_used_bytes()?;
        let line = json!({"gtt_mib": mib(gtt), "gtt_delta_mib": mib(gtt.saturating_sub(self.baseline_gtt)), "ctx": self.window.tier_context_tokens()});
        let ended = server.stop()?;
        self.record("3-standin-gtt", line)?;
        self.record("3-standin-ended", json!({"exit": ended}))
    }
}

pub fn server_base() -> String {
    format!("http://{SERVER_HOST}:{SERVER_PORT}")
}
