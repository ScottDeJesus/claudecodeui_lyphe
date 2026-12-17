// protects: src/modules/dispatcher/PlanGates.tsx, src/modules/dispatcher/PlanFace.tsx, src/modules/dispatcher/PlanCard.tsx, .verify/probe-dispatch-card-phases.mjs
// writes: none
//
// A plan card's face is read as source → PlanGates draws four rows with data-gate and data-gate-state from spendParts, SpendColumns, humanizeDuration and sent_back, with a read press that opens SubagentTranscriptView on a soul target in the kit's Dialog; PlanFace draws it when plan.gates is set and keeps the track and phase list for every other plan; the card carries data-single-session and the card-phases probe knows it.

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
const GATES = "src/modules/dispatcher/PlanGates.tsx";
const FACE = "src/modules/dispatcher/PlanFace.tsx";
const PROBE = ".verify/probe-dispatch-card-phases.mjs";

runCase(async () => {
  const wrong = [];
  const gates = await src(GATES);
  const face = await src(FACE);
  if (gates === null) return broken(GATES + " is not on disk");
  if (face === null) return broken(FACE + " is not on disk");
  if (!/export (default )?function PlanGates|export const PlanGates/.test(gates)) wrong.push("PlanGates is not exported");
  if (!/data-gate=/.test(gates)) wrong.push("no row carries data-gate");
  if (!/data-gate-state=/.test(gates)) wrong.push("no row carries data-gate-state");
  for (const [name, re] of [["spendParts", /import\s*\{[^}]*\bspendParts\b[^}]*\}\s*from\s*['"]@\/shared\/spend['"]/], ["SpendColumns", /\bSpendColumns\b/], ["humanizeDuration", /\bhumanizeDuration\b/], ["SubagentTranscriptView", /\bSubagentTranscriptView\b/], ["Dialog", /\bDialog\b/], ["a soul target", /kind:\s*'soul'/], ["launch_id", /\blaunch_id\b/], ["sent_back", /\bsent_back\b/]]) if (!re.test(gates)) wrong.push("PlanGates does not use " + name);
  for (const g of ["scenarios", "build", "review", "docs"]) if (!new RegExp("['\"`.]" + g + "\\b").test(gates)) wrong.push("PlanGates names no '" + g + "' gate");
  if (/dangerouslySetInnerHTML/.test(gates)) wrong.push("PlanGates meets a raw-HTML sink");
  if (!/\bPlanGates\b/.test(face) || !/\bplan\.gates\b/.test(face)) wrong.push("PlanFace does not draw PlanGates on plan.gates");
  if (!/<StatusFlow\b/.test(face) || !/data-dispatcher-phases/.test(face)) wrong.push("PlanFace lost the track or the phase list of an ordinary plan");
  const marked = [gates, face, (await src("src/modules/dispatcher/PlanCard.tsx")) ?? ""].some((t) => /data-single-session/.test(t));
  if (!marked) wrong.push("no card carries data-single-session");
  const probe = await raw(PROBE);
  if (probe === null) wrong.push(PROBE + " is not on disk");
  else if (!/data-single-session/.test(probe) || !/\[data-gate\]/.test(probe)) wrong.push("the card-phases probe does not know the single card");
  if (wrong.length > 0) return broken(say(wrong));
  return held("PlanGates draws four data-gate rows from spendParts, SpendColumns and humanizeDuration with a soul transcript press; PlanFace swaps it in on plan.gates and keeps the track; the probe knows the single card");
});
