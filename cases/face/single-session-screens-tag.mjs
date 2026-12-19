// protects: src/modules/dispatcher/SingleTag.tsx, src/modules/kanban/card-drawer/KanbanCardDrawer.tsx, src/modules/dispatcher/PlanFace.tsx, src/modules/i18n/locales/
// writes: none
//
// A card whose single is not null is read as source → SingleTag is a neutral kit Badge reading Single session beside the pick in S12's four forms (automatic at or over the line, automatic under it, set in Agent Chains, files alone before launch), each form said in en and spelled in es and ko, drawn on the plan card's face and in KanbanCardDrawer from card.single.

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
const TAG = "src/modules/dispatcher/SingleTag.tsx";
const DRAWER = "src/modules/kanban/card-drawer/KanbanCardDrawer.tsx";
const FORMS = [
  [/^\{\{\w+\}\} · \{\{\w+\}\} files, \{\{\w+\}\} or more$/, "automatic, at or over the line"],
  [/^\{\{\w+\}\} · \{\{\w+\}\} files, under \{\{\w+\}\}$/, "automatic, under the line"],
  [/^\{\{\w+\}\} · set in Agent Chains$/, "the row's"],
  [/^\{\{\w+\}\} files$/, "before the launch"],
];

runCase(async () => {
  const wrong = [];
  const tag = await src(TAG);
  const drawer = await src(DRAWER);
  if (tag === null) return broken(TAG + " is not on disk");
  if (drawer === null) return broken(DRAWER + " is not on disk");
  if (!/import\s*\{[^}]*\bBadge\b[^}]*\}\s*from\s*['"]@\/shared\/ui['"]/.test(tag)) wrong.push("SingleTag does not draw the kit's Badge");
  if (/tone=\{?\s*['"](?!neutral)/.test(tag)) wrong.push("SingleTag's Badge carries a tone other than neutral");
  if (/dangerouslySetInnerHTML/.test(tag)) wrong.push("SingleTag meets a raw-HTML sink");
  const flats = {};
  for (const loc of LOCALES) flats[loc] = await flatten(loc);
  for (const [re, what] of FORMS) {
    const ids = [...flats.en].filter(([id, v]) => /^[^:]+:dispatcher\.single\./.test(id) && re.test(norm(v)));
    if (ids.length === 0) wrong.push("en holds no word for the " + what + " form");
    for (const [id, v] of ids) for (const loc of ["es", "ko"]) {
      const w = flats[loc].get(id);
      if (typeof w !== "string" || w.trim() === "" || w === v) wrong.push(loc + " does not spell the " + what + " form");
    }
  }
  if (!/\bSingleTag\b/.test(drawer) || !/\.single\b/.test(drawer)) wrong.push("KanbanCardDrawer does not draw SingleTag from card.single");
  let used = false;
  for (const rel of ["src/modules/dispatcher/PlanFace.tsx", "src/modules/dispatcher/PlanGates.tsx", "src/modules/dispatcher/PlanCard.tsx"]) used = used || /<SingleTag\b/.test((await src(rel)) ?? "");
  if (!used) wrong.push("the plan card's face draws no SingleTag");
  if (wrong.length > 0) return broken(say(wrong));
  return held("SingleTag is a neutral kit Badge with S12's four pick forms spelled in en, es and ko, drawn on the plan face and in the card drawer from card.single");
});
