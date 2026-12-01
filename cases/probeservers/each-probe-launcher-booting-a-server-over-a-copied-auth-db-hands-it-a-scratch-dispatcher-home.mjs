// protects: scripts/apps-probe-env.sh, scripts/sunset-probe.sh, .verify/compaction-call-lines-whole.sh, /home/lyphe/.claude/cases/lib/areterelaylib.py
// writes: none
//
// THE PROBE SERVERS: a launcher that boots a second server/index.ts over a COPY of auth.db (DATABASE_PATH) and leaves
// DISPATCHER_HOME to fall back to the live ~/.claude/state/dispatcher gives that server the live dispatcher's notes: its
// board-dispatch lane applied six live notes into its copy and stamped them applied (2026-12-01). Every such boot hands
// its server, in the same statement or subshell, a DISPATCHER_HOME off the live store or a KANBAN_DISPATCH lane switch.
//
// Read from disk, nothing run: each tsx ... server/index.ts command of a launcher, with the continuation lines and the
// subshell that carry its environment, judged for DATABASE_PATH and DISPATCHER_HOME. compaction-call-lines-whole.sh
// boots through apps-probe-env.sh's boot_probe_server, so it holds when that boot holds. The house suite's Arete relay
// harness (areterelaylib.py) runs over houselib.scratch_house, whose DISPATCHER_HOME is scratch, and mounts no
// board-dispatch lane: that pairing must stay.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const HOUSE_LIB = path.join(os.homedir(), ".claude", "cases", "lib");

function readOr(file) {
  try { return fs.readFileSync(file, "utf8"); } catch { return null; }
}

/** Each server/index.ts boot of a shell file: the line number and the text that carries its environment. */
function boots(text) {
  const lines = text.split("\n").map((l) => (l.trim().startsWith("#") ? "" : l));
  const found = [];
  lines.forEach((l, i) => {
    if (!/tsx\b/.test(l) || !/\bserver\/index\.ts\b/.test(l)) return;
    let s = i;
    while (s > 0 && /\\\s*$/.test(lines[s - 1])) s--;
    let start = s;
    for (let j = s - 1; j >= Math.max(0, s - 60); j--) {
      const tr = lines[j].trim();
      if (tr === "(") { start = j; break; }
      if (/^\)/.test(tr) || /\(\)\s*\{\s*$/.test(tr)) break;
    }
    found.push({ at: i + 1, block: lines.slice(start, i + 1).join("\n") });
  });
  return found;
}

const ASSIGN = (name) => new RegExp("(?:^|[\\s;(])(?:export\\s+)?" + name + "=(\"([^\"]*)\"|'([^']*)'|([^\\s;]*))", "g");

/** A DISPATCHER_HOME value that is, or falls back to, the live store. */
function liveHome(value) {
  const v = value.trim();
  return v === "" || /^\$\{?DISPATCHER_HOME\}?$/.test(v) || /\.claude\/state\/dispatcher\/?\}?$/.test(v);
}

/** Why a boot's environment pairs a scratch auth.db with the live store, or null when it does not. */
function pairFault(block) {
  if (!/(?:^|[\s;(])(?:export\s+)?DATABASE_PATH=/.test(block)) return null;
  if (/(?:^|[\s;(])(?:export\s+)?KANBAN_DISPATCH\w*=\S/.test(block)) return null;
  const homes = [...block.matchAll(ASSIGN("DISPATCHER_HOME"))].map((m) => m[2] ?? m[3] ?? m[4] ?? "");
  if (homes.length === 0) return "no DISPATCHER_HOME";
  const live = homes.filter(liveHome);
  return live.length > 0 ? "DISPATCHER_HOME on the live store (" + live.join(", ") + ")" : null;
}

/** The faults of one launcher's own boots, or a reason it cannot be judged. */
function judgeLauncher(rel, mustBoot) {
  const text = readOr(path.join(REPO, rel));
  if (text === null) return { missing: rel + " is not on disk" };
  const own = boots(text).filter((b) => /DATABASE_PATH=/.test(b.block));
  if (mustBoot && own.length === 0) return { missing: rel + " holds no server/index.ts boot that sets DATABASE_PATH: this case must follow it" };
  const faults = own.map((b) => ({ b, why: pairFault(b.block) })).filter((x) => x.why)
    .map((x) => rel + " line " + x.b.at + ": its server/index.ts boot sets DATABASE_PATH to a scratch copy and " + x.why + ", so the probe server's board-dispatch lane reads the live dispatcher's notes");
  return { text, faults, count: own.length };
}

runCase(async () => {
  const wrong = [];
  const apps = judgeLauncher("scripts/apps-probe-env.sh", true);
  if (apps.missing) return cannotRun(apps.missing);
  wrong.push(...apps.faults);
  const sunset = judgeLauncher("scripts/sunset-probe.sh", true);
  if (sunset.missing) return cannotRun(sunset.missing);
  wrong.push(...sunset.faults);

  const compaction = judgeLauncher(".verify/compaction-call-lines-whole.sh", false);
  if (compaction.missing) return cannotRun(compaction.missing);
  wrong.push(...compaction.faults);
  const code = compaction.text.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
  const ownLive = [...code.matchAll(ASSIGN("DISPATCHER_HOME"))].map((m) => m[2] ?? m[3] ?? m[4] ?? "").filter(liveHome);
  if (ownLive.length > 0) wrong.push(".verify/compaction-call-lines-whole.sh: sets DISPATCHER_HOME on the live store (" + ownLive.join(", ") + ")");
  if (/apps-probe-env\.sh/.test(code) && /\bboot_probe_server\b/.test(code) && apps.faults.length > 0)
    wrong.push(".verify/compaction-call-lines-whole.sh: boots its server through scripts/apps-probe-env.sh's boot_probe_server over a copied auth.db, which hands it no scratch DISPATCHER_HOME");

  const arete = readOr(path.join(HOUSE_LIB, "areterelaylib.py"));
  const house = readOr(path.join(HOUSE_LIB, "houselib.py"));
  const rnd = readOr(path.join(HOUSE_LIB, "rndrelaylib.py"));
  if (arete === null || house === null || rnd === null) return cannotRun("the house suite's areterelaylib.py, houselib.py or rndrelaylib.py is not under " + HOUSE_LIB);
  const scratchHouse = (house.split(/\ndef scratch_house\(/)[1] ?? "").split(/\ndef /)[0];
  if (!/DISPATCHER_HOME/.test(scratchHouse)) wrong.push("/home/lyphe/.claude/cases/lib/areterelaylib.py: its ground comes from houselib.scratch_house, which no longer sets a scratch DISPATCHER_HOME");
  if (!/env\s*=\s*scratch_house\(t\)/.test(arete)) wrong.push("/home/lyphe/.claude/cases/lib/areterelaylib.py: its ground() no longer starts from scratch_house(t), so its scratch DATABASE_PATH may meet the live dispatcher store");
  if (/DISPATCHER_HOME/.test(arete)) wrong.push("/home/lyphe/.claude/cases/lib/areterelaylib.py: names DISPATCHER_HOME itself, over scratch_house's scratch store");
  const lane = /createKanbanDispatchModule|modules\/kanban-dispatch\/|["'][^"'\n]*server\/index\.(?:ts|js)["']/; // what the relay imports or spawns, never its prose
  if (lane.test(arete) || lane.test(rnd)) wrong.push("/home/lyphe/.claude/cases/lib/areterelaylib.py: its relay program mounts the board-dispatch lane or the whole server");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("apps-probe-env.sh (" + apps.count + " boot), sunset-probe.sh (" + sunset.count + " boot) and compaction-call-lines-whole.sh through boot_probe_server hand their server a dispatcher home off the live store; the Arete relay stays on scratch_house's scratch store with no board-dispatch lane");
});
