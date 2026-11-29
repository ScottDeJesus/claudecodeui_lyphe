// protects: src/modules/i18n/locales/en/common.json, src/modules/cerberus/fixes/FixesView.tsx, src/modules/cerberus/fixes/FixProblemRow.tsx, src/modules/cerberus/fixes/FixOpenings.tsx, src/modules/cerberus/fixes/FixStandingLine.tsx, src/modules/agent-launch/AgentLaunchCerberus.tsx
// writes: none
//
// The Fixes page's and the Cerberus chain section's words (cerberus--fix-pipeline, phase 9): every t('<key>') with a whole literal
// key in the fixes files and AgentLaunchCerberus.tsx resolves in en (a plural key by its _one/_other forms); the dynamic families
// (section., pill., count.) hold their members; and the words under cerberus.fixes and agentLaunch.cerberus carry the design's
// sentences word for word (a typographic apostrophe reads as a straight one). The phrase operator ruling 2 forbids, built here
// from its three words, appears in no file of src/modules/cerberus, src/modules/agent-launch or in en/common.json.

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
async function english() {
  try {
    return JSON.parse(await readFile(path.join(REPO, "src/modules/i18n/locales/en/common.json"), "utf8"));
  } catch {
    return {};
  }
}
const importsFrom = (text, name, from) =>
  new RegExp("import\\s*(type\\s*)?\\{[^}]*\\b" + name + "\\b[^}]*\\}\\s*from\\s*['\"]" + from.replace(/[/.]/g, "\\$&") + "['\"]").test(text);
const at = (o, key) => key.split(".").reduce((x, k) => (x && typeof x === "object" ? x[k] : undefined), o);

const WORDS = [
  "Fixes", "Waiting for you", "Not being worked", "Being fixed", "Waiting its turn", "Being diagnosed", "Fixed lately",
  "Fix on its own", "On — Cerberus's board walks its tickets.", "Off — tickets wait here until you turn it on.",
  "Fixers at once", "How many of Cerberus's tickets are fixed at the same time. The other boards keep their own limit.",
  "Open Cerberus's board", "Fixable", "Feature-size", "No cause found", "Start again", "Close the ticket", "Run it", "Run it on its own",
];
const BANNED = ["simple", "code", "fix"].join(" ");
const values = (o) => (typeof o === "string" ? [o] : o && typeof o === "object" ? Object.values(o).flatMap(values) : []);
const norm = (s) => s.replace(/[‘’]/g, "'");

async function filesUnder(rel) {
  const out = [];
  let entries = [];
  try {
    entries = await readdir(path.join(REPO, rel), { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const child = rel + "/" + e.name;
    if (e.isDirectory()) out.push(...(await filesUnder(child)));
    else if (/\.(tsx?|css|md|json)$/.test(e.name)) out.push(child);
  }
  return out;
}

runCase(async () => {
  const en = await english();
  const fixes = at(en, "cerberus.fixes");
  if (!fixes || typeof fixes !== "object") return broken("en/common.json holds no cerberus.fixes words");
  const wrong = [];
  const said = new Set(values(fixes).map(norm));
  for (const w of WORDS) if (!said.has(w)) wrong.push("no cerberus.fixes word reads " + JSON.stringify(w));
  if (at(en, "agentLaunch.cerberus.title") !== "Cerberus") wrong.push("agentLaunch.cerberus.title is not Cerberus");
  if (at(en, "agentLaunch.cerberus.codeMode") !== "Code Mode") wrong.push("agentLaunch.cerberus.codeMode is not Code Mode");
  const section = fixes.section ?? {};
  const want = ["Waiting for you", "Not being worked", "Being fixed", "Waiting its turn", "Being diagnosed", "Fixed lately"];
  if (JSON.stringify(Object.values(section).map(norm).sort()) !== JSON.stringify([...want].sort())) wrong.push("cerberus.fixes.section holds " + JSON.stringify(Object.values(section)));
  const pill = fixes.pill ?? {};
  if (JSON.stringify(Object.values(pill).sort()) !== JSON.stringify(["Feature-size", "Fixable", "No cause found"])) wrong.push("cerberus.fixes.pill holds " + JSON.stringify(Object.values(pill)));
  const resolves = (key) => typeof at(en, key) === "string" || typeof at(en, key + "_one") === "string" || typeof at(en, key + "_other") === "string";
  const asking = ["src/modules/cerberus/fixes/FixesView.tsx", "src/modules/cerberus/fixes/FixProblemRow.tsx", "src/modules/cerberus/fixes/FixOpenings.tsx", "src/modules/cerberus/fixes/FixStandingLine.tsx", "src/modules/agent-launch/AgentLaunchCerberus.tsx"];
  let keys = 0;
  for (const rel of asking) {
    const text = await source(rel);
    if (text === null) {
      wrong.push(rel + " is not on disk");
      continue;
    }
    for (const m of text.matchAll(/\bt\(\s*'([A-Za-z0-9_.]+)'\s*[,)]/g)) {
      keys += 1;
      if (!resolves(m[1])) wrong.push(path.basename(rel) + " asks " + m[1] + ", which en does not hold");
    }
  }
  const scanned = [...(await filesUnder("src/modules/cerberus")), ...(await filesUnder("src/modules/agent-launch")), "src/modules/i18n/locales/en/common.json"];
  for (const rel of scanned) {
    const raw = await readFile(path.join(REPO, rel), "utf8").catch(() => "");
    if (raw.toLowerCase().includes(BANNED)) wrong.push(rel + " says the phrase ruling 2 forbids");
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held(keys + " literal keys resolve, the " + WORDS.length + " design sentences are said word for word, and " + scanned.length + " files hold none of ruling 2's three words");
});
