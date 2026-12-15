// protects: /home/lyphe/.claude/hooks/dispatcher/store_lanes.py, /home/lyphe/.claude/hooks/dispatcher/store.py, /home/lyphe/.claude/hooks/dispatcher/cmd/lane_fingerprints.py, server/shared/dispatcher-lane-stamps.service.ts, server/shared/dispatcher-store-watch.service.ts
// writes: none
//
// The store watch pokes a store lane only when its counter moved, and a counter moves on a write to the tables the lane's
// triggers name (hooks/dispatcher/store_lanes.py). The map is only as true as the tables each show READS: a table a show reads
// that moves another lane alone leaves that show's screen stale after a write to it (measured 2026-12-15 on the live store:
// arete show reads hunt_nights and hunt_sittings, which moved only housekeeping; housekeeping show reads cards (a ticket's
// card_state), which moved only arete). Each show is run once, in process, under SQLite's authorizer, which names every table
// it reads; the lane triggers are read off sqlite_master. The shows are reads. No model call; nothing is written.

import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const TRACE = `
import contextlib, io, json, os, runpy, sqlite3, sys
reads, lives = set(), []
def authorizer(action, a1, a2, db, source):
    if action == 20 and a1: reads.add(a1)
    return 0
real = sqlite3.connect
def connect(*a, **k):
    conn = real(*a, **k)
    conn.set_authorizer(authorizer)
    lives.append(conn)
    return conn
sqlite3.connect = connect
sys.argv = ["dispatcher"] + sys.argv[1:]
try:
    with contextlib.redirect_stdout(io.StringIO()):
        runpy.run_module("dispatcher", run_name="__main__")
except SystemExit:
    pass
sqlite3.connect = real
from dispatcher import store
conn = real(store.db_path())
lanes = {}
for name, table, sql in conn.execute("SELECT name, tbl_name, sql FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'lane\\\\_%' ESCAPE '\\\\'"):
    for lane in ("rnd", "arete", "housekeeping"):
        if "'lane_" + lane + "'" in sql: lanes.setdefault(table, set()).add(lane)
print(json.dumps({"reads": sorted(reads), "lanes": {k: sorted(v) for k, v in lanes.items()}}))
`;
const QUIET = new Set(["meta", "stamps", "intents", "case_runs", "case_triage"]);
const SHOWS = [["rnd", ["rnd", "show", "--json"]], ["arete", ["arete", "show", "--json"]], ["housekeeping", ["housekeeping", "show", "--json"]]];

const run = (script, args) => new Promise((resolve) => {
  const env = { ...process.env, PYTHONPATH: path.join(os.homedir(), ".claude", "hooks") };
  for (const key of ["DISPATCHER_HOME", "PLAN_RUNNER_STATE_DIR", "CARDS_CONFIG_PATH"]) delete env[key];
  execFile("python3", ["-P", script, ...args], { env, cwd: "/tmp", encoding: "utf8", timeout: 90000, maxBuffer: 16 << 20 }, (error, stdout, stderr) =>
    resolve({ error, out: String(stdout), err: String(stderr) }));
});

runCase(async (t) => {
  const dir = await scratchDir(t, "lane-reads");
  const script = path.join(dir, "trace.py");
  (await import("node:fs")).writeFileSync(script, TRACE);
  const wrong = [];
  const said = [];
  for (const [lane, args] of SHOWS) {
    const ran = await run(script, args);
    let seen;
    try { seen = JSON.parse(ran.out.trim().split("\n").pop()); } catch { return cannotRun("the trace of '" + args.join(" ") + "' gave no answer: " + (ran.err || ran.out).trim().split("\n").pop().slice(0, 200)); }
    if (!seen.reads.length) return cannotRun("the trace of '" + args.join(" ") + "' saw no table read");
    const bad = [];
    for (const table of seen.reads) {
      if (table.startsWith("sqlite_") || QUIET.has(table)) continue;
      const moves = seen.lanes[table] ?? [];
      if (!moves.includes(lane)) bad.push(table + (moves.length ? " (moves " + moves.join("+") + " only)" : " (moves no lane)"));
    }
    said.push(lane + " reads " + seen.reads.filter((x) => !x.startsWith("sqlite_")).length + " tables");
    if (bad.length) wrong.push(lane + " show reads " + bad.join(", ") + ", whose writes do not move the " + lane + " stamp");
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("every table each store show reads moves that show's stamp (" + said.join("; ") + ")");
});
