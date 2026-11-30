// With scripts/sunset-probe.sh's boot_probe_server handing the probe server DISPATCH_SOULS_STATE_DIR and UNIVERSE_STATE_DIR → the value the boot assigns each is expanded in bash once with the caller having exported a scratch path of its own and once with nothing exported → the caller's exported path is the one the server gets (as .verify/kaylee-eyes-scratch.sh relies on for its seeded dispatch-souls folder), and with nothing exported it is a path under the slot's scratch prefix.
//
// protects: scripts/sunset-probe.sh, .verify/kaylee-eyes-scratch.sh
// writes: none
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { spawnSync } from "node:child_process";
import fs from "node:fs";

const LIB = "/home/lyphe/.claude/claudecodeui_lyphe/scripts/sunset-probe.sh";
const VARS = ["DISPATCH_SOULS_STATE_DIR", "UNIVERSE_STATE_DIR"];
const PREFIX = "/tmp/sunset9-";
const CALLER = "/tmp/case-caller-scratch/state";

/** The word the boot assigns VAR, expanded in bash with \$prefix set to the slot's prefix and VAR exported or not. */
function expand(word, name, exported) {
  const set = exported === undefined ? "unset " + name : "export " + name + "=" + JSON.stringify(exported);
  const r = spawnSync("bash", ["--noprofile", "--norc", "-c", "prefix=" + PREFIX + "; SUNSET_PREFIX=" + PREFIX + "; " + set + "; printf %s " + word], { encoding: "utf8", timeout: 10000 });
  return r.status === 0 ? r.stdout : null;
}

runCase(async () => {
  if (!fs.existsSync(LIB)) return cannotRun("scripts/sunset-probe.sh is not on this box");
  const text = fs.readFileSync(LIB, "utf8");
  const start = text.indexOf("boot_probe_server() {");
  if (start < 0) return broken("scripts/sunset-probe.sh defines no boot_probe_server");
  const end = text.indexOf("\n}\n", start);
  const body = text.slice(start, end < 0 ? undefined : end);
  const parts = [];
  for (const v of VARS) {
    const m = body.match(new RegExp("(?:^|\\s)" + v + "=(\"(?:[^\"\\\\]|\\\\.)*\"|\\S+)", "m"));
    if (!m) continue; // not assigned on the boot line: the server inherits the caller's value
    const mine = CALLER + "/" + v.toLowerCase();
    const withCaller = expand(m[1], v, mine);
    const bare = expand(m[1], v, undefined);
    if (withCaller !== mine) parts.push("boot_probe_server hands the server " + v + "=" + withCaller + " although the caller exported " + mine + " (.verify/kaylee-eyes-scratch.sh exports its own seeded " + v + " before the boot)");
    if (bare === null || !bare.startsWith(PREFIX)) parts.push("with nothing exported, boot_probe_server hands the server " + v + "=" + bare + ", not a path under the slot's prefix " + PREFIX);
  }
  if (parts.length) return broken(parts.join("; "));
  return held("both state roots follow the caller's exported path and fall back to the slot's scratch prefix");
});
