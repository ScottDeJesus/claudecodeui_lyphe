// protects: src/modules/arete/index.ts, src/modules/arete/
// writes: none
// HOUSEKEEPING IS A SECOND BINDING OF THE STATION (housekeeping-tab, phase 6, seam J; REQUIREMENTS: "Capability modules, never cloned
// engines"): the barrel exports HousekeepingStation through lazy() beside the lazy AreteStation, so its read is made only when the face
// is turned to; no file under src imports its module eagerly; that module draws AreteStation with line 'housekeeping' and declares none
// of the station's own pieces. Files are read as text, comments left out; nothing is imported or run.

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

const esc = (s) => s.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
async function moduleAt(spec) {
  let rel = null;
  if (spec.startsWith("@/")) rel = "src/" + spec.slice(2);
  else if (spec.startsWith("./")) rel = "src/modules/arete/" + spec.slice(2);
  if (rel === null) return null;
  for (const ext of ["", ".tsx", ".ts", "/index.tsx", "/index.ts"]) {
    const text = await source(rel + ext);
    if (text !== null) return { rel: rel + ext, text };
  }
  return null;
}

runCase(async () => {
  const barrel = await source("src/modules/arete/index.ts");
  if (barrel === null) return broken("src/modules/arete/index.ts is not on disk");
  const wrong = [];
  if (!/export\s+const\s+AreteStation\s*=\s*lazy\(/.test(barrel)) wrong.push("the barrel no longer exports AreteStation through lazy()");
  const lazyAt = /export\s+const\s+HousekeepingStation\s*=\s*lazy\(\s*(?:async\s*)?\(\)\s*=>\s*import\(\s*['"]([^'"]+)['"]\s*\)([^;]*)/.exec(barrel);
  if (!lazyAt) return verdict(["the barrel exports no HousekeepingStation = lazy(() => import(...))", ...wrong], "");
  const spec = lazyAt[1];
  const named = /default\s*:\s*\w+\.(\w+)/.exec(lazyAt[2]);
  const exportName = named ? named[1] : "default";
  const mod = await moduleAt(spec);
  if (mod === null) return verdict(["the barrel's HousekeepingStation imports " + spec + ", which is not on disk", ...wrong], "");
  const exported = exportName === "default" ? /export\s+default\b/.test(mod.text) : new RegExp("export\\s+(?:function|const)\\s+" + exportName + "\\b").test(mod.text);
  if (!exported) wrong.push(mod.rel + " exports no " + exportName + ", which the barrel's lazy() takes");
  if (!/<AreteStation\b[\s\S]{0,400}?\bline\s*=\s*(?:\{\s*)?['"]housekeeping['"]/.test(mod.text)) wrong.push(mod.rel + " does not draw <AreteStation line=\"housekeeping\">");
  const own = /(?:function|const|class)\s+(ExpenseRow|TicketRow|SuggestionRow|GroundRow|AreteSettingsSheet|AreteOpenings|AreteStation)\b/.exec(mod.text);
  if (own) wrong.push(mod.rel + " declares its own " + own[1] + " (a clone, not a binding)");
  const eager = new RegExp("(?:^|[\\s;])(?:import(?!\\s+type\\b)|export)\\b[^;]*?\\bfrom\\s*['\"]" + esc(spec.replace(/\.tsx?$/, "")) + "(?:\\.tsx?)?['\"]");
  for (const file of await filesUnder(path.join(REPO, "src"))) {
    const text = code(await readFile(file, "utf8"));
    if (eager.test(text)) wrong.push(path.relative(REPO, file) + " imports " + spec + " eagerly");
  }
  return verdict(wrong, "HousekeepingStation is lazy beside the lazy AreteStation; " + mod.rel + " draws AreteStation on the housekeeping line, declares none of its pieces and is imported eagerly nowhere");
});
