// protects: server/modules/transcript-engine/index.ts, server/modules/transcript-engine/engine-resident.ts, server/modules/transcript-engine/engine-serve-lines.ts, rust/transcript-engine/src/rows.rs, rust/transcript-engine/src/lines.rs, rust/transcript-engine/src/serve.rs
// writes: none
//
// Real data through the door (rust-transcript-readers-rest, seam 4): readClaudeHistoryRows over the box's largest
// settled transcript hands back, in file order, exactly the rows the history rule keeps from the same bytes: an
// object line, the job's sessionId, no turn lookalike, a re-written string uuid in its first copy's place. The
// transcript is copied to scratch first so a write to it cannot land between the two reads.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { broken, cannotRun, held, runCase } from '../lib/case.mjs';
import { scratchDir } from '../lib/scratch.mjs';

const DOOR = '../../server/modules/transcript-engine/index.ts';
const PROJECTS = path.join(os.homedir(), '.claude', 'projects');
const SETTLED_MS = 10 * 60 * 1000;

/** The history rule, from the sentence: an object line, the job's sessionId, no turn lookalike; a re-written string uuid in its first copy's place. Lines end at a newline only. */
function historyRule(bytes, session) {
  const kept = [];
  const slot = new Map();
  for (const line of bytes.toString("utf8").split("\n")) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    if (row === null || typeof row !== "object" || Array.isArray(row)) continue;
    if (row.sessionId !== session) continue;
    const role = row.message == null ? undefined : row.message.role;
    if ((role === "user" || role === "assistant") && row.type !== "user" && row.type !== "assistant") continue;
    const uuid = typeof row.uuid === "string" ? row.uuid : null;
    if (uuid !== null && slot.has(uuid)) kept[slot.get(uuid)] = row;
    else { if (uuid !== null) slot.set(uuid, kept.length); kept.push(row); }
  }
  return kept;
}

function largestSettled(): { file: string; size: number } | null {
  let best: { file: string; size: number } | null = null;
  for (const project of fs.readdirSync(PROJECTS, { withFileTypes: true })) {
    if (!project.isDirectory()) continue;
    const folder = path.join(PROJECTS, project.name);
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.jsonl')) continue;
      const file = path.join(folder, entry.name);
      const stat = fs.statSync(file);
      if (Date.now() - stat.mtimeMs < SETTLED_MS) continue;
      if (!best || stat.size > best.size) best = { file, size: stat.size };
    }
  }
  return best;
}

runCase(async (t: any) => {
  const found = largestSettled();
  if (!found) return cannotRun('no settled Claude transcript under ' + PROJECTS);
  const dir = await scratchDir(t, 'history-rows-real');
  const copy = path.join(dir, path.basename(found.file));
  fs.copyFileSync(found.file, copy);
  const session = path.basename(found.file, '.jsonl');
  const want = historyRule(fs.readFileSync(copy), session);
  if (want.length === 0) return cannotRun(found.file + ' holds no row of session ' + session);
  const door: any = await import(DOOR);
  if (typeof door.readClaudeHistoryRows !== 'function') return broken('the door exports no readClaudeHistoryRows');
  const got = await door.readClaudeHistoryRows(copy, session);
  for (let i = 0; i < Math.max(got.length, want.length); i++) {
    const a = got[i] === undefined ? 'absent' : JSON.stringify(got[i]);
    const b = want[i] === undefined ? 'nothing' : JSON.stringify(want[i]);
    if (a !== b) return broken(path.basename(found.file) + ': row ' + i + ' of ' + got.length + ' is ' + a.slice(0, 120) + ' where ' + b.slice(0, 120) + ' (of ' + want.length + ') was due');
  }
  return held(got.length + ' rows of ' + path.basename(found.file) + ' (' + (found.size / 1048576).toFixed(1) + ' MB) equal the history rule row for row');
});
