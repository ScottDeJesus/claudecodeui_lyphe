//! The model processes the window starts, each owned through its handle, and the HTTP door to them.

use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::thread::sleep;
use std::time::{Duration, Instant};

use serde_json::Value;

use crate::launch::Launch;
use crate::report::log_tail;
use crate::Result;

/// A 520,000-token Qwen4 load reads gigabytes through mmap; llama-server announces readiness
/// only on /health, so the wait for it is a bounded poll.
const HEALTH_TIMEOUT: Duration = Duration::from_secs(900);
const HEALTH_POLL: Duration = Duration::from_millis(500);
/// SIGTERM lets llama-server close its context, which unlinks the tier's backing file.
const STOP_GRACE: Duration = Duration::from_secs(60);
const STOP_POLL: Duration = Duration::from_millis(100);
const QUICK_TIMEOUT: Duration = Duration::from_secs(3);
const BODY_LIMIT_BYTES: u64 = 512 << 20;
const HTTP_OK_FIRST: u16 = 200;
const HTTP_OK_LAST: u16 = 299;

pub struct Http {
    agent: ureq::Agent,
}

impl Http {
    /// No timeout: a completion at depth takes minutes, and the window's unit bounds the whole run.
    pub fn patient() -> Http {
        Http::with_timeout(None)
    }

    pub fn quick() -> Http {
        Http::with_timeout(Some(QUICK_TIMEOUT))
    }

    fn with_timeout(timeout: Option<Duration>) -> Http {
        let config = ureq::Agent::config_builder().http_status_as_error(false).timeout_global(timeout).build();
        Http { agent: ureq::Agent::new_with_config(config) }
    }

    pub fn post_json(&self, url: &str, body: &Value) -> Result<Value> {
        let text = serde_json::to_string(body)?;
        let request = self.agent.post(url).header("Content-Type", "application/json");
        let response = request.send(text.as_str()).map_err(|e| format!("POST {url}: {e}"))?;
        read_json(url, response)
    }

    /// The status of a GET, or None when nothing answers.
    pub fn status(&self, url: &str) -> Option<u16> {
        self.agent.get(url).call().ok().map(|response| response.status().as_u16())
    }
}

fn read_json(url: &str, mut response: ureq::http::Response<ureq::Body>) -> Result<Value> {
    let status = response.status().as_u16();
    let text = response.body_mut().with_config().limit(BODY_LIMIT_BYTES).read_to_string()?;
    if !(HTTP_OK_FIRST..=HTTP_OK_LAST).contains(&status) {
        let shown: String = text.chars().take(300).collect();
        return Err(format!("{url} answered {status}: {shown}").into());
    }
    serde_json::from_str(&text).map_err(|e| format!("{url} sent no JSON: {e}").into())
}

/// Polls /health until it is OK; `check_alive` fails the wait when the thing being waited on has died.
pub fn wait_health(base: &str, label: &str, mut check_alive: impl FnMut() -> Result<()>) -> Result<()> {
    let http = Http::quick();
    let started = Instant::now();
    let url = format!("{base}/health");
    loop {
        check_alive()?;
        if http.status(&url) == Some(HTTP_OK_FIRST) {
            return Ok(());
        }
        if started.elapsed() > HEALTH_TIMEOUT {
            return Err(format!("{label}: /health not OK within {} s", HEALTH_TIMEOUT.as_secs()).into());
        }
        sleep(HEALTH_POLL);
    }
}

pub struct Finished {
    pub code: Option<i32>,
    pub log: PathBuf,
}

/// A llama-server child. It is ended through this handle: `stop`, or `Drop` on any early exit.
pub struct LlamaServer {
    child: Option<Child>,
    pub base: String,
    pub log: PathBuf,
}

impl LlamaServer {
    /// Spawns the server with its output in `<log_dir>/<label>.log` and returns once /health is OK.
    pub fn start(launch: &Launch, log_dir: &Path, base: &str) -> Result<LlamaServer> {
        let (command_log, child) = spawn(launch, log_dir)?;
        let mut server = LlamaServer { child: Some(child), base: base.to_string(), log: command_log };
        server.wait_healthy(&launch.label)?;
        Ok(server)
    }

    fn wait_healthy(&mut self, label: &str) -> Result<()> {
        let child = self.child.as_mut().expect("a LlamaServer holds its child until stop");
        let log = &self.log;
        wait_health(&self.base, label, || match child.try_wait()? {
            Some(status) => Err(format!("{label} exited with {status} before /health was OK:\n{}", log_tail(log, 12)).into()),
            None => Ok(()),
        })
    }

    /// SIGTERM, a bounded wait on the handle, then kill; returns how the process ended.
    pub fn stop(mut self) -> Result<String> {
        let mut child = self.child.take().expect("a LlamaServer holds its child until stop");
        end_child(&mut child)
    }
}

impl Drop for LlamaServer {
    fn drop(&mut self) {
        if let Some(mut child) = self.child.take() {
            if let Err(error) = end_child(&mut child) {
                eprintln!("kvt-window: could not end a llama-server child: {error}");
            }
        }
    }
}

fn end_child(child: &mut Child) -> Result<String> {
    let pid = child.id();
    if pid > 1 {
        // SAFETY: pid is the id of the child this handle spawned and has not yet reaped.
        unsafe { libc::kill(pid as i32, libc::SIGTERM) };
    }
    let started = Instant::now();
    while started.elapsed() < STOP_GRACE {
        if let Some(status) = child.try_wait()? {
            return Ok(status.to_string());
        }
        sleep(STOP_POLL);
    }
    child.kill()?;
    Ok(format!("killed after {} s: {}", STOP_GRACE.as_secs(), child.wait()?))
}

/// Runs a command to its end, its output in `<log_dir>/<label>.log`.
pub fn run_command(launch: &Launch, log_dir: &Path) -> Result<Finished> {
    let (log, mut child) = spawn(launch, log_dir)?;
    let status = child.wait().map_err(|e| format!("waiting for {}: {e}", launch.label))?;
    Ok(Finished { code: status.code(), log })
}

/// Where a launch's output goes.
pub fn log_path(log_dir: &Path, label: &str) -> PathBuf {
    log_dir.join(format!("{label}.log"))
}

fn spawn(launch: &Launch, log_dir: &Path) -> Result<(PathBuf, Child)> {
    fs::create_dir_all(log_dir).map_err(|e| format!("creating {}: {e}", log_dir.display()))?;
    let log = log_path(log_dir, &launch.label);
    let stdout = File::create(&log).map_err(|e| format!("creating {}: {e}", log.display()))?;
    let stderr = stdout.try_clone()?;
    let mut command = Command::new(&launch.program);
    command.args(&launch.args).stdin(Stdio::null()).stdout(stdout).stderr(stderr);
    command.envs(launch.env.iter().map(|(key, value)| (key, value)));
    if let Some(dir) = &launch.cwd {
        command.current_dir(dir);
    }
    let child = command.spawn().map_err(|e| format!("starting {}: {e}", launch.program))?;
    Ok((log, child))
}
