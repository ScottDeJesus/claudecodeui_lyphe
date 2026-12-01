// protects: src/modules/arete/hooks/useArete.ts, src/modules/arete/AreteStation.tsx, src/modules/arete/HousekeepingStation.tsx, src/modules/rnd/RndPlace.tsx, src/shared/api.ts
// writes: none
// ARETE'S STATION IS TOLD, NOT TICKED (arete-station, phase 8, seam J): one read, GET /api/arete, made by useArete in
// useCerberusFix's shape - on mount, on the arete_state frame the store watch pokes, and on a reconnect, through useServerFrame; a
// burst during a read is one owed read; no interval, no timer. RndPlace runs it once and hands it to the station; nothing else in the module or the
// R&D place reads the route a second way. Her Housekeeping line (housekeeping-tab) reads its own picture the same way, GET /api/housekeeping
// and the housekeeping_state frame, through useArete('housekeeping') in HousekeepingStation alone, made when its face is turned to.
// A reading of the source as it stands, comments stripped.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;

const codeOf = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

function read(rel) {
  try { return fs.readFileSync(path.join(ROOT, rel), "utf8"); } catch { return null; }
}

function sourcesUnder(rel, found = []) {
  let entries = [];
  try { entries = fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true }); } catch { return found; }
  for (const entry of entries) {
    const r = rel + "/" + entry.name;
    if (entry.isDirectory()) sourcesUnder(r, found);
    else if (/\.(ts|tsx)$/.test(entry.name)) found.push(r);
  }
  return found;
}

const HOOK = "src/modules/arete/hooks/useArete.ts";
const STATION = "src/modules/arete/AreteStation.tsx";
const PLACE = "src/modules/rnd/RndPlace.tsx";
const API = "src/shared/api.ts";
const HOUSEKEEPING = "src/modules/arete/HousekeepingStation.tsx";

runCase(async () => {
  const hook = read(HOOK);
  if (hook === null) return broken(HOOK + " is not there");
  const code = codeOf(hook);
  const wrong = [];
  if (!/\buseServerFrame\s*\(/.test(code)) wrong.push(HOOK + " does not call useServerFrame");
  if (!/['"]arete_state['"]/.test(code)) wrong.push(HOOK + " names no arete_state frame");
  if (!/['"]housekeeping_state['"]/.test(code)) wrong.push(HOOK + " names no housekeeping_state frame");
  if (!/\bapi(\.arete|\[\s*line\s*\])\.picture\s*\(/.test(code)) wrong.push(HOOK + " does not read api.arete.picture() or api[line].picture()");
  if (!/\bowed\b/.test(code)) wrong.push(HOOK + " keeps no owed read (a burst is not coalesced)");
  if (/\bset(Interval|Timeout)\s*\(/.test(code)) wrong.push(HOOK + " arms a timer");
  if (!/from\s+['"]@\/shared\/arete-types['"]/.test(code)) wrong.push(HOOK + " does not take its types from src/shared/arete-types");
  const apiCode = codeOf(read(API) ?? "");
  if (!/\bpicture:\s*\(\s*\)\s*=>\s*get\(\s*['"\x60]\/api\/arete['"\x60]\s*\)/.test(apiCode)) wrong.push(API + ": api.arete.picture is not GET /api/arete");
  if (!/\bpicture:\s*\(\s*\)\s*=>\s*get\(\s*['"\x60]\/api\/housekeeping['"\x60]\s*\)/.test(apiCode)) wrong.push(API + ": api.housekeeping.picture is not GET /api/housekeeping");
  const housekeeping = codeOf(read(HOUSEKEEPING) ?? "");
  if ((housekeeping.match(/\buseArete\s*\(/g) || []).length !== 1 || !/\buseArete\s*\(\s*['"]housekeeping['"]\s*\)/.test(housekeeping)) wrong.push(HOUSEKEEPING + " does not make its line's one read, useArete('housekeeping')");
  const station = read(STATION);
  if (station === null) wrong.push(STATION + " is not there");
  else {
    const s = codeOf(station);
    if (/\buseArete\s*\(/.test(s)) wrong.push(STATION + " runs a read of its own (useArete) beside the place's");
    if (!/\{\s*live\s*\}/.test(s)) wrong.push(STATION + " does not take the live read it is handed");
  }
  const place = codeOf(read(PLACE) ?? "");
  const calls = (place.match(/\buseArete\s*\(/g) || []).length;
  if (calls !== 1) wrong.push(PLACE + " calls useArete " + calls + " times, not once");
  if (!/<AreteStation\s+live=\{/.test(place)) wrong.push(PLACE + " does not hand the station its read");
  for (const rel of [...sourcesUnder("src/modules/arete"), PLACE]) {
    const text = codeOf(read(rel) ?? "");
    if (/\bsetInterval\s*\(/.test(text)) wrong.push(rel + " calls setInterval");
    if (/\bfetch\s*\(/.test(text)) wrong.push(rel + " fetches beside src/shared/api.ts");
    if (rel !== HOOK && /\bapi\.arete\.picture\s*\(/.test(text)) wrong.push(rel + " reads GET /api/arete beside useArete");
    if (rel !== HOOK && rel !== PLACE && rel !== HOUSEKEEPING && /\buseArete\s*\(/.test(text)) wrong.push(rel + " runs a second useArete read");
  }
  if (wrong.length > 0) return broken([...new Set(wrong)].join("; "));
  return held("useArete reads GET /api/<line> on mount and <line>_state through useServerFrame with one owed read and no timer; RndPlace runs Arete's once and hands it to the station, HousekeepingStation runs its line's own, and nothing else reads either route");
});
