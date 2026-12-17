// protects: src/modules/i18n/locales/en/common.json, src/modules/i18n/locales/en/settings.json, src/modules/settings/tabs/agents-settings/sections/content/SingleSessionContent.tsx, src/modules/dispatcher/SingleTag.tsx, src/modules/dispatcher/PlanGates.tsx, src/modules/agent-launch/AgentLaunchPanel.tsx
// writes: none
//
// The three Single session screens are drawn → a reader lists every literal t() key in SingleSessionContent, SingleTag, PlanGates and the launch panel's single row, and the design's sentences in en → every key resolves in en, es and ko, S10-S12's sentences (group, master and its description, the three child rows, Single session, the four gate names, the auto-pick sentence) are said in en word for word, and es and ko spell each in their own words.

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
const FILES = [
  "src/modules/settings/tabs/agents-settings/sections/content/SingleSessionContent.tsx",
  "src/modules/dispatcher/SingleTag.tsx",
  "src/modules/dispatcher/PlanGates.tsx",
  "src/modules/agent-launch/AgentLaunchPanel.tsx",
];
const SENTENCES = [
  "Usage-saving mode", "One session builds a feature",
  "One Claude session builds a whole feature from its design: scenarios, build, then review and fix. No phase cut is made. Prometheus still writes the docs.",
  "Bug cards too", "Inline builds too", "Pick the model automatically",
  "From the number of files the design names. The rule is on the Single session row in Edit Agent Chains.",
  "Single session", "Scenarios", "Build", "Review and fix", "Docs",
];
const AUTO = /^With automatic picking on: \{\{\w+\}\} files and up runs on \{\{\w+\}\}, fewer on \{\{\w+\}\}\.$/;
const PARITY = SENTENCES.slice(0, 8);

runCase(async () => {
  const wrong = [];
  const files = [...FILES];
  try {
    for (const n of await readdir(path.join(REPO, "src/modules/agent-launch"))) {
      if (!n.endsWith(".tsx") || files.some((f) => f.endsWith("/" + n))) continue;
      if ((await raw("src/modules/agent-launch/" + n))?.includes("'single'")) files.push("src/modules/agent-launch/" + n);
    }
  } catch {}
  const flats = {};
  for (const loc of LOCALES) flats[loc] = await flatten(loc);
  let keys = 0;
  for (const rel of files) {
    const text = await src(rel);
    if (text === null) { wrong.push(rel + " is not on disk"); continue; }
    const mine = !rel.startsWith("src/modules/agent-launch/");
    for (const m of text.matchAll(/\bt\(\s*['"`]([A-Za-z0-9_.:]+)['"`]/g)) {
      if (!mine && !/single/i.test(m[1])) continue;
      keys += 1;
      for (const loc of LOCALES) if (!hasKey(flats[loc], m[1])) wrong.push(path.basename(rel) + " asks " + m[1] + ", which " + loc + " does not hold");
    }
  }
  const en = flats.en;
  const enValues = new Set([...en.values()].map(norm));
  for (const s of SENTENCES) if (!enValues.has(s)) wrong.push("en holds no word reading " + JSON.stringify(s.slice(0, 40)));
  if (![...en.values()].some((v) => AUTO.test(norm(v)))) wrong.push("en holds no auto-pick sentence 'With automatic picking on: {{at}} files and up runs on {{large}}, fewer on {{small}}.'");
  const ids = [...en.entries()].filter(([, v]) => PARITY.includes(norm(v)) || AUTO.test(norm(v)));
  for (const [id, v] of ids) for (const loc of ["es", "ko"]) {
    const w = flats[loc].get(id);
    if (typeof w !== "string" || w.trim() === "") wrong.push(loc + " lacks " + id);
    else if (w === v) wrong.push(loc + " " + id + " is the English words");
  }
  if (keys === 0) wrong.push("the three screens ask no literal key");
  // The launch panel's older keys are not this task's: only the keys naming the single row are read there.
  if (wrong.length > 0) return broken(say(wrong));
  return held(keys + " literal keys resolve in en, es and ko, and " + ids.length + " of S10-S12's sentences are said in en and spelled in es and ko");
});
