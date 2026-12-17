// protects: src/shared/agent-launch-types.ts, src/modules/agent-launch/AgentLaunchPanel.tsx
// writes: none
//
// Edit Agent Chains' types and panel are read as source → AgentLaunchRow gains kind 'single' and optional auto { at; large; small }, with every earlier kind kept → a file in src/modules/agent-launch draws the single row with the runner rows and builds its auto sentence from at, large and small, while the sorter, tweak and soul rows are still read.

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const raw = (rel) => readFile(path.join(REPO, rel), "utf8").catch(() => null);
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const src = async (rel) => {
  const t = await raw(rel);
  return t === null ? null : code(t);
};
const norm = (s) => String(s).replace(/[‘’]/g, "'");
const LOCALES = ["en", "es", "ko"];

/** Every string leaf of a locale, keyed `<file>:<dotted path>`. */
async function flatten(loc) {
  const dir = "src/modules/i18n/locales/" + loc;
  const out = new Map();
  let names = [];
  try {
    names = (await readdir(path.join(REPO, dir))).filter((n) => n.endsWith(".json"));
  } catch {
    return out;
  }
  for (const n of names) {
    let j;
    try {
      j = JSON.parse(await readFile(path.join(REPO, dir, n), "utf8"));
    } catch {
      continue;
    }
    const walk = (o, p) => {
      for (const [k, v] of Object.entries(o)) {
        const q = p ? p + "." + k : k;
        if (typeof v === "string") out.set(n + ":" + q, v);
        else if (v && typeof v === "object") walk(v, q);
      }
    };
    walk(j, "");
  }
  return out;
}
const hasKey = (flat, key) => {
  const k = key.replace(/^[a-z]+:/, "");
  for (const id of flat.keys()) {
    const p = id.slice(id.indexOf(":") + 1);
    if (p === k || p === k + "_one" || p === k + "_other") return true;
  }
  return false;
};
const say = (wrong) => [...new Set(wrong)].slice(0, 12).join("; ") + (new Set(wrong).size > 12 ? "; …" : "");
const DIR = "src/modules/agent-launch";
const TYPES = "src/shared/agent-launch-types.ts";

runCase(async () => {
  const wrong = [];
  const types = await src(TYPES);
  if (types === null) return broken(TYPES + " is not on disk");
  const from = types.indexOf("export type AgentLaunchRow =");
  const rest = from < 0 ? "" : types.slice(from);
  const end = rest.indexOf("\nexport ", 5);
  const rowBody = end > 0 ? rest.slice(0, end) : rest;
  if (!/kind:\s*[^;]*'single'/.test(rowBody)) wrong.push("AgentLaunchRow.kind has no 'single'");
  if (!/auto\?:\s*\{\s*at:\s*number;\s*large:\s*string;\s*small:\s*string;?\s*\}/.test(rowBody)) wrong.push("AgentLaunchRow has no optional auto { at; large; small }");
  for (const kind of ["soul", "sorter", "tweak", "hunt", "rnd", "arete", "diagnoser"]) if (!rowBody.includes("'" + kind + "'")) wrong.push("the row kinds lost '" + kind + "'");
  let names = [];
  try {
    names = (await readdir(path.join(REPO, DIR))).filter((n) => n.endsWith(".tsx"));
  } catch {
    return broken(DIR + " is not on disk");
  }
  const texts = {};
  for (const n of names) texts[n] = (await src(DIR + "/" + n)) ?? "";
  const drawers = Object.entries(texts).filter(([, t]) => /kind\s*===\s*'single'/.test(t));
  if (drawers.length === 0) wrong.push("no agent-launch file draws the row of kind 'single'");
  else {
    const text = drawers.map(([, t]) => t).join("\n");
    if (!/\.auto\b/.test(text)) wrong.push("no file reads the row's auto");
    if (!/\bat\b\s*[:,}]/.test(text) || !/\blarge\b/.test(text) || !/\bsmall\b/.test(text)) wrong.push("the auto sentence is not built from at, large and small");
    if (/dangerouslySetInnerHTML/.test(text)) wrong.push("a raw-HTML sink");
  }
  const panel = texts["AgentLaunchPanel.tsx"] ?? "";
  for (const kind of ["sorter", "tweak", "soul"]) if (!new RegExp("kind\\s*===\\s*'" + kind + "'").test(panel)) wrong.push("AgentLaunchPanel no longer reads the '" + kind + "' rows");
  if (wrong.length > 0) return broken(say(wrong));
  return held("the 'single' row kind and its auto shape are typed, a file draws the row with the runner rows, and the sorter, tweak and soul rows are still read");
});
