// A SINGLE SESSION IS COUNTED FROM ITS OWN TALLY (analytics-for-saving-mode-and-lean). The CLI's total_cost_usd is a running tally of
// the whole session, and the one figure that holds a compaction's spend: a compaction reports no usage on any message
// (hooks/plan_runner/session_tally.py). So every single-session row of GET /api/analytics/saving-mode?days=366 that names its chain
// is judged against that chain's record: its kind, model, files and compacted are the record's single stamp, and its cost_usd is,
// within a cent, the sum over every session the chain's launches ran in (the docs stage's own session included) of what that
// session's total_cost_usd grew by from launch to launch, each launch's last result event read as session_tally reads it.
//
// protects: server/modules/analytics/, /home/lyphe/.claude/hooks/plan_runner/session_tally.py, /home/lyphe/.claude/hooks/plan_runner/single/
// writes: none

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { api } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROUTE = "/api/analytics/saving-mode?days=366";
const STATE = path.join(os.homedir(), ".claude", "state");
const CHAINS = path.join(STATE, "dispatch-chains");
const SOULS = path.join(STATE, "dispatch-souls");
// A launch's folder as a chain record spells it: dispatch-<soul>-<YYYYMMDD>-<HHMMSS>-<hex>.
const LAUNCH_NAME = /dispatch-[a-z][a-z0-9_-]*?-\d{8}-\d{6}-[0-9a-f]+\b/g;
const STREAMS = ["child.log", "stream.jsonl"];
const SAFE_CHAIN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const CENT = 0.01;
const SAW_ROWS = 5;

const firstLine = (error) => String(error?.message ?? error).split("\n")[0];
const launchedAt = (name) => /(\d{8}-\d{6})-[0-9a-f]+$/.exec(name)?.[1] ?? "";

// The last result event of a launch's stream, as session_tally.final_result reads it; null when it holds none.
function finalResult(launch) {
  for (const stream of STREAMS) {
    let text;
    try {
      text = fs.readFileSync(path.join(SOULS, launch, stream), "utf8");
    } catch (error) {
      if (error?.code === "ENOENT") continue;
      throw error;
    }
    let last = null;
    for (const line of text.split("\n")) {
      if (!line.includes('"result"')) continue;
      let event;
      try {
        event = JSON.parse(line);
      } catch {
        continue; // a wrapper line that is not one JSON event, passed over as session_tally passes it
      }
      if (event?.type === "result") last = event;
    }
    if (last !== null) return last;
  }
  return null;
}

// What every session the launches ran in grew by, summed. A tally lower than the one before it is a restarted session's whole.
function tallyGrowth(launches) {
  const lastBySession = new Map();
  let dollars = 0;
  let read = 0;
  for (const launch of launches) {
    const result = finalResult(launch);
    const total = typeof result?.total_cost_usd === "number" ? result.total_cost_usd : null;
    const session = typeof result?.session_id === "string" ? result.session_id : null;
    if (total === null || session === null) continue;
    read += 1;
    const before = lastBySession.get(session) ?? 0;
    dollars += total >= before ? total - before : total;
    lastBySession.set(session, total);
  }
  return { dollars, read };
}

function readRecord(chain) {
  const text = fs.readFileSync(path.join(CHAINS, chain, "chain.json"), "utf8");
  return { text, record: JSON.parse(text) };
}

function judgeStamp(row, stamp) {
  const wrong = [];
  const files = Array.isArray(stamp.files) ? stamp.files.length : stamp.files;
  if (row.kind !== stamp.job) wrong.push(`${row.chain}: kind ${row.kind}, the stamp's job ${stamp.job}`);
  if (row.model !== stamp.model) wrong.push(`${row.chain}: model ${row.model}, the stamp's ${stamp.model}`);
  if (row.files !== files) wrong.push(`${row.chain}: files ${row.files}, the stamp's ${JSON.stringify(stamp.files)}`);
  if (typeof stamp.compacted === "boolean" && row.compacted !== stamp.compacted) wrong.push(`${row.chain}: compacted ${row.compacted}, the stamp's ${stamp.compacted}`);
  return wrong;
}

runCase(async () => {
  const r = await api(ROUTE);
  if (r.status !== 200) return broken(`GET ${ROUTE} answered ${r.status} ${String(r.text ?? "").slice(0, 160)}`);
  const builds = r.json?.data?.builds;
  if (!Array.isArray(builds)) return broken(`GET ${ROUTE} answered no data.builds list`);
  const singles = builds.filter((row) => row?.arm === "single");
  if (singles.length === 0) return held("no single-session build finished in the last 366 days: no row to judge");
  const wrong = [];
  const unjudged = [];
  const saw = [];
  for (const row of singles) {
    if (typeof row.chain !== "string" || !SAFE_CHAIN.test(row.chain)) {
      wrong.push(`a single row names no chain record: ${JSON.stringify(row).slice(0, 160)}`);
      continue;
    }
    let read;
    try {
      read = readRecord(row.chain);
    } catch (error) {
      wrong.push(`${row.chain}: its chain record is not read — ${firstLine(error)}`);
      continue;
    }
    const stamp = read.record?.single;
    if (stamp === null || typeof stamp !== "object") {
      wrong.push(`${row.chain} is listed single but its record carries no single stamp`);
      continue;
    }
    wrong.push(...judgeStamp(row, stamp));
    const launches = [...new Set(read.text.match(LAUNCH_NAME) ?? [])].sort((a, b) => launchedAt(a).localeCompare(launchedAt(b)));
    const growth = tallyGrowth(launches);
    if (growth.read === 0) {
      unjudged.push(`${row.chain}: none of the ${launches.length} launches its record names holds a result event with a tally`);
      continue;
    }
    if (typeof row.cost_usd !== "number" || Math.abs(row.cost_usd - growth.dollars) > CENT) {
      wrong.push(`${row.chain}: cost_usd ${row.cost_usd}, its sessions' tallies grew by ${growth.dollars.toFixed(4)} over ${growth.read} launches`);
    } else saw.push(`${row.chain} $${row.cost_usd.toFixed(2)} = tally growth over ${growth.read} launches`);
  }
  if (wrong.length > 0) return broken(wrong.slice(0, SAW_ROWS).join("; "));
  if (saw.length === 0) return cannotRun(unjudged.join("; "));
  return held(saw.join("; ") + (unjudged.length > 0 ? `; not judged: ${unjudged.join("; ")}` : ""));
});
