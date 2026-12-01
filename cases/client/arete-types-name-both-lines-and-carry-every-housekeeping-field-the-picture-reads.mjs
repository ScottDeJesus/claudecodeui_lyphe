// protects: src/shared/arete-types.ts
// writes: none
// THE PICTURE NAMES BOTH LINES (housekeeping-tab, phase 6, seam J): AreteLineName is exactly 'arete' | 'housekeeping'; the state frame's
// kind is either line's <line>_state; the settings carry include and exclude; a ground row its flagged count; a run its removed; the
// picture its removed list, each entry id, run, project, unit, reason, removed_at, restored_at; a ticket its lines and struck. Every
// such count is the dispatcher's, counted at the read (MAN-10356). The file is read as text, comments left out; nothing is imported.

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
async function source(rel) {
  try {
    return code(await readFile(path.join(REPO, rel), "utf8"));
  } catch {
    return null;
  }
}
async function filesUnder(dir) {
  const out = [];
  let ents;
  try {
    ents = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of ents) {
    if (ent.name === "node_modules" || ent.name === "story") continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...(await filesUnder(full)));
    else if (/\.(ts|tsx)$/.test(ent.name)) out.push(full);
  }
  return out;
}
async function english() {
  try {
    return JSON.parse(await readFile(path.join(REPO, "src/modules/i18n/locales/en/common.json"), "utf8"));
  } catch {
    return null;
  }
}
function leaves(o, prefix, out) {
  for (const [k, v] of Object.entries(o || {})) {
    if (v && typeof v === "object") leaves(v, prefix + k + ".", out);
    else if (typeof v === "string") out.push([prefix + k, v]);
  }
  return out;
}
const verdict = (wrong, said) => (wrong.length > 0 ? broken(wrong.slice(0, 8).join("; ") + (wrong.length > 8 ? " (+" + (wrong.length - 8) + ")" : "")) : held(said));

function braceFrom(text, start) {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}") {
      depth--;
      if (depth === 0) return text.slice(start + 1, i);
    }
  }
  return null;
}
function typeBody(text, name) {
  const at = new RegExp("export\\s+type\\s+" + name + "\\s*=").exec(text);
  if (!at) return null;
  const start = text.indexOf("{", at.index);
  return start < 0 ? null : braceFrom(text, start);
}
const has = (body, field) => new RegExp("(^|[\\s;{,])(?:readonly\\s+)?" + field + "\\??\\s*:").test(body);
function fieldType(text, body, field) {
  const m = new RegExp("(^|[\\s;{,])(?:readonly\\s+)?" + field + "\\??\\s*:\\s*").exec(body);
  if (!m) return null;
  const rest = body.slice(m.index + m[0].length);
  if (/^(?:readonly\s+)?(?:Array<\s*)?\{/.test(rest)) return braceFrom(rest, rest.indexOf("{"));
  const id = /^(?:readonly\s+)?(?:Array<\s*)?(\w+)/.exec(rest);
  return id ? typeBody(text, id[1]) : null;
}
const ENTRY = ["id", "run", "project", "unit", "reason", "removed_at", "restored_at"];

runCase(async () => {
  const text = await source("src/shared/arete-types.ts");
  if (text === null) return broken("src/shared/arete-types.ts is not on disk");
  const wrong = [];
  const line = /export\s+type\s+AreteLineName\s*=\s*([^;]+);/.exec(text);
  const names = line ? [...line[1].matchAll(/['"]([\w-]+)['"]/g)].map((m) => m[1]).sort() : [];
  if (names.join(",") !== "arete,housekeeping") wrong.push("AreteLineName is " + (line ? line[1].trim() : "not declared") + ", not 'arete' | 'housekeeping'");
  const event = /export\s+type\s+AreteStateEvent\s*=([\s\S]*?);\s*(?:\n|$)/.exec(text);
  let kind = event ? (/kind\s*:\s*([^;}]+)/.exec(event[1]) || [])[1] || "" : "";
  const alias = /^\s*([A-Z]\w*)\s*$/.exec(kind);
  if (alias) kind = (new RegExp("export\\s+type\\s+" + alias[1] + "\\s*=\\s*([^;]+);").exec(text) || [])[1] || kind;
  const bothKinds = /['"]arete_state['"]/.test(kind) && /['"]housekeeping_state['"]/.test(kind);
  if (!bothKinds && !new RegExp("\\$\\{\\s*AreteLineName\\s*\\}_state").test(kind)) wrong.push("AreteStateEvent's kind is " + (kind.trim() || "not found") + ", not either line's <line>_state");
  const want = [["AreteSettings", ["include", "exclude"]], ["AreteGround", ["flagged"]], ["AreteRun", ["removed"]], ["AretePicture", ["removed"]], ["AreteTicket", ["lines", "struck"]]];
  for (const [type, fields] of want) {
    const body = typeBody(text, type);
    if (body === null) { wrong.push(type + " is not declared as an object type"); continue; }
    for (const f of fields) if (!has(body, f)) wrong.push(type + " carries no " + f);
  }
  const settings = typeBody(text, "AreteSettings") || "";
  for (const f of ["include", "exclude"]) if (has(settings, f) && !new RegExp("(^|[\\s;{,])" + f + "\\??\\s*:\\s*(?:readonly\\s+)?(?:string\\[\\]|Array<string>)").test(settings)) wrong.push("AreteSettings' " + f + " is not a list of strings");
  const picture = typeBody(text, "AretePicture") || "";
  if (has(picture, "removed")) {
    const entry = fieldType(text, picture, "removed");
    if (entry === null) wrong.push("AretePicture's removed names no entry shape");
    else for (const f of ENTRY) if (!has(entry, f)) wrong.push("a removed entry carries no " + f);
  }
  return verdict(wrong, "AreteLineName is 'arete' | 'housekeeping', the frame's kind is either line's, and settings, ground, run, picture and ticket carry include/exclude, flagged, removed, the removed entry's seven fields, lines and struck");
});
