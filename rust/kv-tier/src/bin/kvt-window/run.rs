//! `kvt-window run`: the window's sequence, one model process at a time, each result appended as it lands.

use std::error::Error;
use std::path::PathBuf;
use std::process::Command;

use serde_json::json;

use crate::compare::{comparisons, Observed};
use crate::launch::{Launch, Window, SERVER_HOST, SERVER_PORT};
use crate::memory::{self, mib};
use crate::report::{log_tail, ResultsLog};
use crate::server::{log_path, run_command, Finished, Http, LlamaServer};
use crate::{gates, lookahead, parse_flags, plan, qwen, required, Result};

const GATE_FAILURE_LOG_LINES: usize = 20;

#[derive(Clone, Copy)]
pub enum Step {
    Baseline,
    GateStandin,
    GateQwen,
    Unit,
    ChatBuild,
    TierOff,
    TierOn,
}

pub const SEQUENCE: [Step; 7] =
    [Step::Baseline, Step::GateStandin, Step::GateQwen, Step::Unit, Step::ChatBuild, Step::TierOff, Step::TierOn];

impl Step {
    pub fn title(self) -> &'static str {
        match self {
            Step::Baseline => "1-baseline: mem_info_gtt_used and MemAvailable with llama-chat gone",
            Step::GateStandin => "2-gate-standin: the stand-in on Vulkan0 with the tier, perplexities against the CPU's, then its server's GTT",
            Step::GateQwen => "3-gate-qwen: Qwen4 on the tier build by hand, /health, GTT, ended",
            Step::Unit => "4-unit: llama-chat-tier started, /health, GTT, stopped",
            Step::ChatBuild => "5-chat-build: llama-chat's own build, depth 65536 and 100000",
            Step::TierOff => "6-tier-off: the new build, tier off and row lists off, depth to 100000, then llama-batched-bench",
            Step::TierOn => "7-tier-on: the new build with the tier, depth 65536 to 131072, the needle at the last",
        }
    }

    /// A gate that fails ends the window: nothing after it is worth the minutes llama-chat stays down.
    pub fn is_gate(self) -> bool {
        matches!(self, Step::GateStandin | Step::GateQwen)
    }

    fn name(self) -> &'static str {
        self.title().split(':').next().unwrap_or("step")
    }
}

pub fn run_cli(args: &[String]) -> Result<()> {
    let flags = parse_flags(args, &["--out"], &["--plan"])?;
    let window = Window::load(&PathBuf::from(required(&flags, "--out")?))?;
    if flags.contains_key("--plan") {
        return plan::print_plan(&window);
    }
    if let Some(drift) = &window.unit_drift {
        return Err(drift.clone().into());
    }
    refuse_while_chat_runs()?;
    Session::open(window)?.run_all()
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
    /// Every depth step that landed, kept for the comparisons and the lookahead A/B made at the end.
    pub observed: Vec<Observed>,
    /// The log of the last process started, whose end a failed gate shows.
    last_log: Option<PathBuf>,
}

impl Session {
    fn open(window: Window) -> Result<Session> {
        let base = server_base();
        if Http::quick().status(&format!("{base}/health")).is_some() {
            return Err(format!("something already answers on {base}; one model process at a time").into());
        }
        let results = ResultsLog::open(&window.out)?;
        Ok(Session { window, results, http: Http::patient(), baseline_gtt: 0, observed: Vec::new(), last_log: None })
    }

    pub fn record(&mut self, step: &str, record: serde_json::Value) -> Result<()> {
        self.results.append(step, record)
    }

    pub fn require_memory(&self, label: &str, needed: u64) -> Result<()> {
        memory::check_start(label, memory::mem_available_bytes()?, needed)
    }

    /// Runs a command to its end, its output in the window's logs.
    pub fn run_tool(&mut self, launch: &Launch) -> Result<Finished> {
        let log_dir = self.window.log_dir();
        self.last_log = Some(log_path(&log_dir, &launch.label));
        run_command(launch, &log_dir)
    }

    /// Starts a llama-server as a child on the window's port and returns once /health is OK.
    pub fn start_server(&mut self, launch: &Launch) -> Result<LlamaServer> {
        let log_dir = self.window.log_dir();
        self.last_log = Some(log_path(&log_dir, &launch.label));
        LlamaServer::start(launch, &log_dir, &server_base())
    }

    /// The gates come first and end the run; after them a step that fails is recorded and the next still runs.
    fn run_all(mut self) -> Result<()> {
        for step in SEQUENCE {
            eprintln!("kvt-window: {}", step.title());
            if let Err(error) = self.run_step(step) {
                if step.is_gate() {
                    return self.fail_gate(step, error.as_ref());
                }
                eprintln!("kvt-window: {} failed: {error}", step.name());
                self.record(step.name(), json!({"error": error.to_string()}))?;
            }
            if matches!(step, Step::GateQwen) {
                println!("kvt-window: gates passed");
            }
        }
        self.record_analysis()
    }

    fn run_step(&mut self, step: Step) -> Result<()> {
        // A failure before this step's first process starts must not show the previous step's log.
        self.last_log = None;
        match step {
            Step::Baseline => self.baseline(),
            Step::GateStandin => gates::standin(self),
            Step::GateQwen => gates::qwen_by_hand(self),
            Step::Unit => qwen::unit(self),
            Step::ChatBuild => qwen::chat_build(self),
            Step::TierOff => qwen::tier_off(self),
            Step::TierOn => qwen::tier_on(self),
        }
    }

    /// The failure and the end of the failing process's log go to results.jsonl before the marker is printed, so a
    /// reader who sees the marker finds the record.
    fn fail_gate(&mut self, step: Step, error: &dyn Error) -> Result<()> {
        let log_tail = self.last_log.as_deref().map(|log| log_tail(log, GATE_FAILURE_LOG_LINES)).unwrap_or_default();
        let log = self.last_log.as_ref().map(|path| path.display().to_string());
        let recorded = self.record(step.name(), json!({"gate_failed": true, "error": error.to_string(), "log": log, "log_tail": log_tail}));
        println!("kvt-window: gate failed");
        recorded?;
        Err(format!("{} failed; the window ends here so llama-chat comes back: {error}", step.name()).into())
    }

    fn baseline(&mut self) -> Result<()> {
        self.baseline_gtt = memory::gtt_used_bytes()?;
        let available = memory::mem_available_bytes()?;
        self.record("1-baseline", json!({"gtt_mib": mib(self.baseline_gtt), "mem_available_mib": mib(available)}))
    }

    /// From the depth steps that landed, even when a step after them failed: the comparisons at 65536 and 100000, and the lookahead A/B.
    fn record_analysis(&mut self) -> Result<()> {
        for line in comparisons(&self.observed) {
            self.record("7-compare", line)?;
        }
        if let Some(line) = lookahead::summary(&self.observed) {
            self.record("7-lookahead", line)?;
        }
        Ok(())
    }
}

pub fn server_base() -> String {
    format!("http://{SERVER_HOST}:{SERVER_PORT}")
}
