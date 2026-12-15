//! The commands the window starts, built from llama-chat's own unit so their flags never drift from
//! what the house runs (MAN-434, MAN-435).

use std::fmt;
use std::fs;
use std::path::{Path, PathBuf};

use crate::Result;

pub const BUILD_DIR: &str = "/opt/llama.cpp-b13313-kvtier";
pub const STANDIN_MODEL: &str = "/home/data/llama/kv-tier/standin-qwen4exp-8l.gguf";
pub const TIER_DIR: &str = "/home/data/llama/kv-tier";
pub const SERVER_HOST: &str = "127.0.0.1";
pub const SERVER_PORT: u16 = 18090;
pub const CHAT_PORT: u16 = 8090;
pub const TIER_UNIT: &str = "llama-chat-tier";

const THINKING_OFF_CONF: &str = "/etc/systemd/system/llama-chat.service.d/thinking-off.conf";
const TIER_UNIT_INSTALLED: &str = "/etc/systemd/system/llama-chat-tier.service";
const TIER_UNIT_REPO: &str = "/home/lyphe/.claude/claudecodeui_lyphe/deploy/llama-tier/llama-chat-tier.service";
const TIER_CONTEXT_TOKENS: &str = "524288";
const TIER_POOL_MIB: &str = "400";
const PERPLEXITY_POOL_MIB: &str = "80";
const PERPLEXITY_CHUNKS: &str = "3";
const DEFAULT_UBATCH: &str = "512";
const CONTEXT_FLAGS: [&str; 2] = ["--ctx-size", "-c"];
const UBATCH_FLAGS: [&str; 2] = ["-ub", "--ubatch-size"];
const PORT_FLAGS: [&str; 1] = ["--port"];
const SERVER_ENV: [(&str, &str); 3] =
    [("LD_LIBRARY_PATH", BUILD_DIR), ("GGML_VK_DISABLE_GDN_CHUNKED", "1"), ("GGML_VK_FA_SPARSE_DISABLE", "1")];
/// The model-shaping flags of llama-chat's server that llama-batched-bench also takes, and how many values each has.
const BENCH_FLAGS: [(&str, usize); 11] = [
    ("--model", 1), ("-ngl", 1), ("-dev", 1), ("--threads", 1), ("--n-cpu-moe", 1), ("--no-host", 0),
    ("-ot", 1), ("--load-mode", 1), ("--lazy-mode", 1), ("--no-repack", 0), ("--flash-attn", 1),
];

#[derive(Clone)]
pub struct Launch {
    pub label: String,
    pub program: String,
    pub args: Vec<String>,
    pub env: Vec<(String, String)>,
    pub cwd: Option<String>,
}

impl Launch {
    fn in_build(label: &str, binary: &str, args: Vec<String>) -> Launch {
        Launch {
            label: label.to_string(),
            program: format!("{BUILD_DIR}/{binary}"),
            args,
            env: SERVER_ENV.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect(),
            cwd: Some(BUILD_DIR.to_string()),
        }
    }

    fn sudo_systemctl(label: &str, verb: &str) -> Launch {
        let args = ["-n", "systemctl", verb, TIER_UNIT].map(String::from).to_vec();
        Launch { label: label.to_string(), program: "sudo".to_string(), args, env: Vec::new(), cwd: None }
    }
}

impl fmt::Display for Launch {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        if let Some(cwd) = &self.cwd {
            write!(f, "cd {cwd} && ")?;
        }
        for (key, value) in &self.env {
            write!(f, "{key}={} ", shell_word(value))?;
        }
        write!(f, "{}", shell_word(&self.program))?;
        self.args.iter().try_for_each(|arg| write!(f, " {}", shell_word(arg)))
    }
}

fn shell_word(word: &str) -> String {
    let plain = !word.is_empty() && word.chars().all(|c| c.is_ascii_alphanumeric() || "_@%+=:,./-".contains(c));
    if plain { word.to_string() } else { format!("'{}'", word.replace('\'', "'\\''")) }
}

pub enum Perplexity {
    CpuTierOff,
    VulkanTierOn,
}

pub struct Window {
    pub out: PathBuf,
    pub tier_flags_source: &'static str,
    chat_flags: Vec<String>,
    tier_flags: Vec<String>,
}

impl Window {
    pub fn load(out: &Path) -> Result<Window> {
        let conf = fs::read_to_string(THINKING_OFF_CONF).map_err(|e| format!("reading {THINKING_OFF_CONF}: {e}"))?;
        let chat_flags = exec_start_flags(&conf).ok_or_else(|| format!("{THINKING_OFF_CONF} has no ExecStart"))?;
        let (tier_flags, tier_flags_source) = tier_flags(&chat_flags);
        Ok(Window { out: out.to_path_buf(), tier_flags_source, chat_flags, tier_flags })
    }

    pub fn text_path(&self) -> PathBuf {
        self.out.join("source.txt")
    }

    pub fn log_dir(&self) -> PathBuf {
        self.out.join("logs")
    }

    pub fn tier_context_tokens(&self) -> u64 {
        flag_value(&self.tier_flags, &CONTEXT_FLAGS).and_then(|v| v.parse().ok()).unwrap_or(0)
    }

    pub fn chat_context_tokens(&self) -> u64 {
        flag_value(&self.chat_flags, &CONTEXT_FLAGS).and_then(|v| v.parse().ok()).unwrap_or(0)
    }

    pub fn backend_ops(&self, op: &str) -> Launch {
        let args = ["test", "-b", "Vulkan0", "-o", op].map(String::from).to_vec();
        Launch::in_build(&format!("backend-ops-{op}"), "test-backend-ops", args)
    }

    pub fn perplexity(&self, depth: u64, mode: Perplexity) -> Launch {
        let mut args = strings(&["-m", STANDIN_MODEL, "-f"]);
        args.push(self.text_path().display().to_string());
        let depth = depth.to_string();
        args.extend(strings(&["-c", &depth, "-b", &depth, "--chunks", PERPLEXITY_CHUNKS, "--flash-attn", "on"]));
        let label = match mode {
            Perplexity::CpuTierOff => {
                args.extend(strings(&["-dev", "none", "-ngl", "0"]));
                "perplexity-cpu"
            }
            Perplexity::VulkanTierOn => {
                args.extend(strings(&["-dev", "Vulkan0", "-ngl", "99", "--kv-unified", "--kv-tier-dir", TIER_DIR]));
                args.extend(strings(&["--kv-tier-pool-mib", PERPLEXITY_POOL_MIB, "--kv-tier-lookahead", "ab"]));
                "perplexity-vulkan-tier"
            }
        };
        Launch::in_build(label, "llama-perplexity", args)
    }

    /// The stand-in on the card at the tier's full context, to read what the card gives up.
    pub fn standin_server(&self) -> Launch {
        let ubatch = flag_value(&self.tier_flags, &UBATCH_FLAGS).unwrap_or(DEFAULT_UBATCH);
        let mut args = strings(&["-m", STANDIN_MODEL, "--alias", "standin", "-ngl", "99", "-dev", "Vulkan0"]);
        args.extend(strings(&["--ctx-size", TIER_CONTEXT_TOKENS, "--parallel", "1", "--flash-attn", "on", "-ub", ubatch]));
        args.extend(strings(&["--kv-unified", "--kv-tier-dir", TIER_DIR, "--kv-tier-pool-mib", TIER_POOL_MIB, "--kv-tier-lookahead", "ab"]));
        args.extend(strings(&["--cache-ram", "0", "--no-webui", "--host", SERVER_HOST, "--port", &SERVER_PORT.to_string()]));
        Launch::in_build("standin-server", "llama-server", args)
    }

    /// Qwen4 with the tier off: llama-chat's flags on the new build, on the window's port.
    pub fn qwen_off_server(&self, context: u64) -> Launch {
        Launch::in_build("qwen-tier-off", "llama-server", self.server_flags(&self.chat_flags, context, None))
    }

    /// Qwen4 with the tier on: llama-chat-tier's flags with lookahead ab, on the window's port.
    pub fn qwen_tier_server(&self, context: u64) -> Launch {
        Launch::in_build("qwen-tier-on", "llama-server", self.server_flags(&self.tier_flags, context, Some("ab")))
    }

    fn server_flags(&self, flags: &[String], context: u64, lookahead: Option<&str>) -> Vec<String> {
        let mut flags = flags.to_vec();
        set_flag(&mut flags, &CONTEXT_FLAGS, &context.to_string());
        set_flag(&mut flags, &PORT_FLAGS, &SERVER_PORT.to_string());
        if let Some(mode) = lookahead {
            set_flag(&mut flags, &["--kv-tier-lookahead"], mode);
        }
        flags
    }

    /// llama-batched-bench at short context with 1 and 2 parallel sequences, on llama-chat's model flags.
    pub fn batched_bench(&self) -> Launch {
        let mut args = Vec::new();
        let mut flags = self.chat_flags.iter();
        while let Some(flag) = flags.next() {
            let Some(&(_, arity)) = BENCH_FLAGS.iter().find(|(name, _)| *name == flag.as_str()) else { continue };
            args.push(flag.clone());
            args.extend(flags.by_ref().take(arity).cloned());
        }
        args.extend(strings(&["-c", "4096", "-b", "2048", "-ub", "512", "-npp", "512", "-ntg", "32", "-npl", "1,2"]));
        Launch::in_build("batched-bench", "llama-batched-bench", args)
    }

    pub fn unit_start(&self) -> Launch {
        Launch::sudo_systemctl("unit-start", "start")
    }

    pub fn unit_stop(&self) -> Launch {
        Launch::sudo_systemctl("unit-stop", "stop")
    }
}

fn strings(words: &[&str]) -> Vec<String> {
    words.iter().map(|w| w.to_string()).collect()
}

/// The tier unit's own ExecStart flags when its file exists (installed, else the repo's); otherwise
/// llama-chat's flags with the tier's context, pool and a 512 micro-batch, which the plan says it derived.
fn tier_flags(chat_flags: &[String]) -> (Vec<String>, &'static str) {
    for (path, source) in [(TIER_UNIT_INSTALLED, "installed unit"), (TIER_UNIT_REPO, "repo unit")] {
        let flags = fs::read_to_string(path).ok().and_then(|text| exec_start_flags(&text));
        if let Some(flags) = flags {
            return (flags, source);
        }
    }
    let mut flags = chat_flags.to_vec();
    set_flag(&mut flags, &CONTEXT_FLAGS, TIER_CONTEXT_TOKENS);
    set_flag(&mut flags, &UBATCH_FLAGS, DEFAULT_UBATCH);
    // --parallel 1 leaves the cache non-unified, and the tier refuses that.
    flags.push("--kv-unified".to_string());
    set_flag(&mut flags, &["--kv-tier-dir"], TIER_DIR);
    set_flag(&mut flags, &["--kv-tier-pool-mib"], TIER_POOL_MIB);
    set_flag(&mut flags, &["--kv-tier-lookahead"], "off");
    (flags, "derived from llama-chat's flags (no tier unit file yet)")
}

/// The flags (program dropped) of the last non-empty ExecStart= in a unit or drop-in.
pub fn exec_start_flags(unit: &str) -> Option<Vec<String>> {
    let mut found = None;
    let mut lines = unit.lines();
    while let Some(line) = lines.next() {
        let Some(rest) = line.trim().strip_prefix("ExecStart=") else { continue };
        let mut command = rest.to_string();
        while command.ends_with('\\') {
            command.pop();
            match lines.next() {
                Some(next) => command.push_str(&format!(" {}", next.trim())),
                None => break,
            }
        }
        found = if command.trim().is_empty() { None } else { Some(command) };
    }
    let words = systemd_words(&found?);
    Some(words.into_iter().skip(1).collect())
}

/// systemd's word splitting: whitespace separates, quotes group, a backslash escapes inside double quotes.
fn systemd_words(command: &str) -> Vec<String> {
    let mut words = Vec::new();
    let mut word = String::new();
    let mut in_word = false;
    let mut quote: Option<char> = None;
    let mut chars = command.chars();
    while let Some(c) = chars.next() {
        match (quote, c) {
            (None, ' ' | '\t') => {
                if in_word {
                    words.push(std::mem::take(&mut word));
                    in_word = false;
                }
            }
            (None, '"' | '\'') => {
                quote = Some(c);
                in_word = true;
            }
            (Some(open), _) if c == open => quote = None,
            (Some('"'), '\\') => word.extend(chars.next()),
            _ => {
                word.push(c);
                in_word = true;
            }
        }
    }
    if in_word {
        words.push(word);
    }
    words
}

pub fn flag_value<'a>(flags: &'a [String], names: &[&str]) -> Option<&'a str> {
    let at = flags.iter().position(|f| names.contains(&f.as_str()))?;
    flags.get(at + 1).map(String::as_str)
}

fn set_flag(flags: &mut Vec<String>, names: &[&str], value: &str) {
    match flags.iter().position(|f| names.contains(&f.as_str())) {
        Some(at) if at + 1 < flags.len() => flags[at + 1] = value.to_string(),
        _ => flags.extend([names[0].to_string(), value.to_string()]),
    }
}
