// With scripts/sunset-probe.sh deleted while .verify/lib/scratch-wardens.sh, .verify/cerberus-whole.sh, .verify/lib/simple-list-stack.sh, .verify/planning-card-press/stack.sh and the other .verify/scripts harnesses still source it → every file under .verify/ and scripts/ that sources it is read and the library is sourced in a bash child from the repo root → the library exists, sourcing it defines sunset_paths, sunset_holds_claim, probe_db, mint_token, boot_probe_server and stop_probe_server, and every loader's source line points at a file that is there.
//
// protects: scripts/sunset-probe.sh, scripts/apps-probe-env.sh, .verify/lib/scratch-wardens.sh, .verify/cerberus-whole.sh, .verify/lib/simple-list-stack.sh, .verify/planning-card-press/stack.sh, .verify, scripts
// writes: none
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const REPO = "/home/lyphe/.claude/claudecodeui_lyphe";
const LIB_REL = "scripts/sunset-probe.sh";
const LIB = path.join(REPO, LIB_REL);
const NAMED = [".verify/lib/scratch-wardens.sh", ".verify/cerberus-whole.sh", ".verify/lib/simple-list-stack.sh", ".verify/planning-card-press/stack.sh"];
const FUNCS = ["sunset_paths", "sunset_holds_claim", "probe_db", "mint_token", "boot_probe_server", "stop_probe_server"];
const ROOTS = [".verify", "scripts"];
const SKIP_DIRS = new Set(["node_modules", "artifacts", "shots", ".git"]);
const MAX_BYTES = 2 * 1024 * 1024;
const SOURCE_LINE = /(?:^|[\s;&|(])(?:\.|source)\s+[^\n]*sunset-probe\.sh/;
const TOKEN = /["']?([^\s"';)]*sunset-probe\.sh)/;

function files(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) files(p, out); }
    else if (e.isFile() && fs.statSync(p).size < MAX_BYTES) out.push(p);
  }
  return out;
}

/** The path a source line names, resolved: a plain path against the loader's folder or the repo, one built from a variable to the repo's scripts/ copy. */
function resolves(token, loaderAbs, line) {
  if (token.includes("$") || line.slice(0, line.indexOf(token)).includes("$")) return fs.existsSync(LIB);
  if (path.isAbsolute(token)) return fs.existsSync(token);
  return fs.existsSync(path.resolve(path.dirname(loaderAbs), token)) || fs.existsSync(path.resolve(REPO, token));
}

runCase(async () => {
  if (!fs.existsSync(path.join(REPO, ".verify"))) return cannotRun(".verify is not on this box");
  const loaders = new Map(); // rel -> [unresolved tokens]
  for (const root of ROOTS) {
    for (const abs of files(path.join(REPO, root), [])) {
      const rel = path.relative(REPO, abs);
      if (rel === LIB_REL) continue;
      const text = fs.readFileSync(abs, "utf8");
      if (!text.includes("sunset-probe.sh")) continue;
      const lines = text.split("\n").filter((l) => !l.trim().startsWith("#") && SOURCE_LINE.test(l));
      if (!lines.length) continue;
      loaders.set(rel, lines.map((l) => [(l.match(TOKEN) || [])[1], l]).filter(([t, l]) => t && !resolves(t, abs, l)).map(([t]) => t));
    }
  }
  const parts = [];
  if (!fs.existsSync(LIB)) parts.push(LIB_REL + " is missing");
  else {
    const probe = spawnSync("bash", ["--noprofile", "--norc", "-c",
      "trap 'for f in " + FUNCS.join(" ") + "; do declare -F \"$f\" >/dev/null && echo \"HAS $f\"; done' EXIT; . ./" + LIB_REL + " </dev/null >/dev/null 2>&1"],
      { cwd: REPO, encoding: "utf8", timeout: 30000 });
    const has = new Set((probe.stdout || "").split("\n").filter((l) => l.startsWith("HAS ")).map((l) => l.slice(4)));
    const lacking = FUNCS.filter((f) => !has.has(f));
    if (lacking.length) parts.push("sourcing " + LIB_REL + " leaves " + lacking.join(", ") + " undefined");
  }
  for (const n of NAMED) {
    if (!fs.existsSync(path.join(REPO, n))) { parts.push(n + " is gone"); continue; }
    const bad = loaders.get(n);
    // A library like scratch-wardens.sh never sources the probe: it says its callers have, and calls the probe's functions.
    if (!loaders.has(n) && !fs.existsSync(LIB) && fs.readFileSync(path.join(REPO, n), "utf8").includes("sunset-probe.sh")) parts.push(n + " needs " + LIB_REL + " sourced by its callers, and it is not there");
    if (bad && bad.length) parts.push(n + " sources a sunset-probe.sh that is not there (" + bad[0] + ")");
    const syntax = spawnSync("bash", ["-n", path.join(REPO, n)], { encoding: "utf8" });
    if (syntax.status !== 0) parts.push(n + " does not parse: " + (syntax.stderr || "").split("\n")[0]);
  }
  const others = [...loaders].filter(([rel, bad]) => !NAMED.includes(rel) && bad.length).map(([rel]) => rel);
  if (others.length) parts.push(others.length + " more loader(s) under .verify/scripts source a missing sunset-probe.sh (" + others.slice(0, 5).join(", ") + (others.length > 5 ? ", …" : "") + ")");
  if (parts.length) return broken(parts.join("; "));
  return held(LIB_REL + " stands and defines all six functions; all " + loaders.size + " loaders under .verify and scripts source a file that is there");
});
