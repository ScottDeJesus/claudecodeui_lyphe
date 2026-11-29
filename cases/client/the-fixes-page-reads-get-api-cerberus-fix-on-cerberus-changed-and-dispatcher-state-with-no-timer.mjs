// protects: src/modules/cerberus/hooks/useCerberusFix.ts, src/modules/cerberus/fixes/FixesView.tsx, src/shared/api.ts
// writes: none
// THE FIXES PAGE IS TOLD, NOT TICKED. Its one read is GET /api/cerberus/fix (api.cerberus.fix in src/shared/api.ts), made by
// useCerberusFix on mount and again on every cerberus_changed hint and dispatcher_state frame, through useServerFrame. The hook
// holds no interval and no timeout; FixesView reads through it, and no file of the fixes folder fetches, polls or reads the route
// a second way. A reading of the source as it stands, comments stripped.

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

const HOOK = "src/modules/cerberus/hooks/useCerberusFix.ts";
const VIEW = "src/modules/cerberus/fixes/FixesView.tsx";
const API = "src/shared/api.ts";

runCase(async () => {
  const hook = read(HOOK);
  if (hook === null) return broken(HOOK + " is not there");
  const code = codeOf(hook);
  const wrong = [];
  if (!/\buseServerFrame\s*\(/.test(code)) wrong.push(HOOK + " does not call useServerFrame");
  for (const frame of ["cerberus_changed", "dispatcher_state"]) if (!new RegExp("['\"]" + frame + "['\"]").test(code)) wrong.push(HOOK + " names no " + frame);
  if (!/\bapi\.cerberus\.fix\s*\(/.test(code)) wrong.push(HOOK + " does not read api.cerberus.fix()");
  if (/\bset(Interval|Timeout)\s*\(/.test(code)) wrong.push(HOOK + " arms a timer");
  if (!/\bfix:\s*\([^)]*\)\s*=>\s*get\(\s*['"\x60]\/api\/cerberus\/fix['"\x60]\s*\)/.test(codeOf(read(API) ?? ""))) wrong.push(API + ": api.cerberus.fix is not GET /api/cerberus/fix");
  const view = read(VIEW);
  if (view === null) wrong.push(VIEW + " is not there");
  else if (!/\buseCerberusFix\s*\(/.test(codeOf(view))) wrong.push(VIEW + " does not read through useCerberusFix");
  for (const rel of sourcesUnder("src/modules/cerberus/fixes")) {
    const text = codeOf(read(rel) ?? "");
    if (/\bsetInterval\s*\(/.test(text)) wrong.push(rel + " calls setInterval");
    if (/\bfetch\s*\(/.test(text)) wrong.push(rel + " fetches beside src/shared/api.ts");
    if (/\bapi\.cerberus\.fix\s*\(/.test(text)) wrong.push(rel + " reads GET /api/cerberus/fix beside the hook");
  }
  if (wrong.length > 0) return broken([...new Set(wrong)].join("; "));
  return held("useCerberusFix reads GET /api/cerberus/fix on mount and on cerberus_changed and dispatcher_state through useServerFrame, with no timer; FixesView reads through it and nothing in fixes reads the route beside it");
});
