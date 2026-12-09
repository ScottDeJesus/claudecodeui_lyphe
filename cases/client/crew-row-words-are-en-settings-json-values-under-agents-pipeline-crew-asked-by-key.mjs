// protects: src/modules/i18n/locales/en/settings.json, src/modules/settings/tabs/agents-settings/sections/content/RunnerCrewRow.tsx
// writes: none
//
// The "Who picks the crew" row's words live in the locale file as its neighbours' do (modular-pipelines--settings-row, phase 1):
// en settings.json's agents.pipelineCrew beside agents.cpuLimit holds the design's sentences word for word, and every
// agents.pipelineCrew.<key> the row asks through t() resolves there (a counted key through its _one and _other).
// The files are read as text; nothing is imported or run.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIR = "src/modules/settings/tabs/agents-settings/sections/content/";
const ROW = path.join(REPO, DIR + "RunnerCrewRow.tsx");
const code = (text) =>
  text.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const EN = path.join(REPO, "src/modules/i18n/locales/en/settings.json");
const WANT = {
  label: "Who picks the crew",
  description: "Who builds and who reviews each phase of a plan",
  "choices.odysseus": "Odysseus picks",
  "choices.script": "The pipeline file picks",
  noneRecorded: "No phase has been recorded yet",
};
const at = (node, key) => key.split(".").reduce((n, k) => (n && typeof n === "object" ? n[k] : undefined), node);
const bare = (s) => (typeof s === "string" ? s.trim().replace(/\.$/, "") : s);

runCase(async () => {
  let en;
  try {
    en = JSON.parse(await readFile(EN, "utf8"));
  } catch (error) {
    return broken("en settings.json could not be read: " + String(error.message).split("\n")[0]);
  }
  const crew = en?.agents?.pipelineCrew;
  if (!crew || typeof crew !== "object") return broken("en settings.json has no agents.pipelineCrew");
  if (!en.agents.cpuLimit) return broken("en settings.json has no agents.cpuLimit beside it to be a neighbour of");
  const wrong = [];
  for (const [key, words] of Object.entries(WANT)) {
    if (bare(at(crew, key)) !== words) wrong.push("agents.pipelineCrew." + key + " reads " + JSON.stringify(at(crew, key)) + ", not " + JSON.stringify(words));
  }
  const other = (crew.agreed_other ?? crew.agreed ?? "").replace(/\u00a0/g, " "); // a no-break space is typography, not a word
  if (typeof other !== "string" || !other.startsWith("The pipeline file agreed with Odysseus on {{same") || !other.includes("}} of {{count") || !/phases\.?$/.test(other)) {
    wrong.push("agents.pipelineCrew.agreed(_other) reads " + JSON.stringify(other) + ", not the agreed-on-<same>-of-<recorded>-phases line");
  }
  let row = "";
  try {
    row = code(await readFile(ROW, "utf8"));
  } catch {
    wrong.push(DIR + "RunnerCrewRow.tsx is not on disk");
  }
  const asked = [...new Set([...row.matchAll(/\bt\(\s*['"]agents\.pipelineCrew\.([\w.]+)['"]/g)].map((m) => m[1]))];
  if (row && asked.length === 0) wrong.push("RunnerCrewRow.tsx asks no agents.pipelineCrew key");
  for (const key of asked) {
    const found = typeof at(crew, key) === "string" || (typeof crew[key + "_one"] === "string" && typeof crew[key + "_other"] === "string");
    if (!found) wrong.push("the row asks agents.pipelineCrew." + key + ", which en settings.json does not hold");
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("agents.pipelineCrew holds the design's words and all " + asked.length + " keys the row asks resolve: " + asked.join(", "));
});
