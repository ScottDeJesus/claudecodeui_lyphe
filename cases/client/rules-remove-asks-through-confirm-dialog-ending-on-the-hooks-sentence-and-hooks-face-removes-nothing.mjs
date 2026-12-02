// protects: src/modules/rules/, src/modules/i18n/locales/en/common.json
// writes: none
//
// The remove question and the face that removes nothing (rules-screen phase 4, interface 6; the HOOKS.toml manifest is "Written
// by scripts/wire-hook; do not edit"). RemoveRuleDialog draws the kit's ConfirmDialog whose answers read Remove and Keep; its
// written message names {{title}} and {{file}} with the lines and says open sessions keep the rule; its DocStore message names
// {{token}} and {{title}} and says the text stays in its history; both end with rules.remove.hooks, which reads exactly the
// standing sentence. Another file of the place draws the question; HooksFace draws no dialog, input or removal
// call (its only presses reach the rules a hook enforces and open the list it holds), and says hooks are not removed here. Read as text with en/common.json.

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const RULES = path.join(REPO, "src/modules/rules");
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
    else out.push(full);
  }
  return out;
}
const at = (o, key) => key.split(".").reduce((x, k) => (x && typeof x === "object" ? x[k] : undefined), o);
const valueOf = (en, key) => ["", "_one", "_other"].map((s) => at(en, key + s)).find((v) => typeof v === "string");
const KEY = /\bt\(\s*['"]([A-Za-z0-9_.-]+)['"]\s*[,)]/g;
const verdict = (wrong, said) => (wrong.length > 0 ? broken(wrong.slice(0, 8).join("; ") + (wrong.length > 8 ? " (+" + (wrong.length - 8) + ")" : "")) : held(said));

const SENTENCE = "Hooks are not removed here, and one may still enforce this rule.";
const REMOVAL = /RemoveRuleDialog|ConfirmDialog|<Input\b|api\.rules\.(removeWritten|retire)\b/;

function asks(text) {
  const out = [];
  for (const m of text.matchAll(KEY)) out.push({ key: m[1], at: m.index });
  return out;
}

runCase(async () => {
  const wrong = [];
  const en = await english();
  if (en === null) return broken("en/common.json does not parse");
  const dialog = await source("src/modules/rules/RemoveRuleDialog.tsx");
  const hooks = await source("src/modules/rules/HooksFace.tsx");
  if (dialog === null) return broken("src/modules/rules/RemoveRuleDialog.tsx is not on disk");
  if (hooks === null) return broken("src/modules/rules/HooksFace.tsx is not on disk");
  if (!/<ConfirmDialog\b/.test(dialog)) wrong.push("RemoveRuleDialog draws no ConfirmDialog");
  const said = at(en, "rules.remove.hooks");
  if (said !== SENTENCE) wrong.push("rules.remove.hooks reads " + JSON.stringify(said ?? null));
  const asked = asks(dialog).map((a) => ({ ...a, value: valueOf(en, a.key) }));
  const values = new Set(asked.map((a) => a.value));
  for (const answer of ["Remove", "Keep"]) if (!values.has(answer)) wrong.push("no answer of the question reads " + answer);
  const written = asked.filter((a) => typeof a.value === "string" && a.value.includes("{{title}}") && a.value.includes("{{file}}") && /line/i.test(a.value) && /session/i.test(a.value));
  const store = asked.filter((a) => typeof a.value === "string" && a.value.includes("{{token}}") && a.value.includes("{{title}}") && /histor/i.test(a.value));
  if (written.length === 0) wrong.push("no message names {{title}}, {{file}}, the lines and the open sessions");
  if (store.length === 0) wrong.push("no message names {{token}}, {{title}} and the history");
  const hookAsk = asked.find((a) => a.key === "rules.remove.hooks");
  if (!hookAsk) wrong.push("RemoveRuleDialog never asks rules.remove.hooks");
  else if (written.concat(store).some((a) => a.at > hookAsk.at)) wrong.push("a message is said after the hooks sentence");
  const others = (await filesUnder(RULES)).filter((f) => /\.tsx$/.test(f) && !/RemoveRuleDialog\.tsx$|HooksFace\.tsx$/.test(f));
  let drawnBy = 0;
  for (const f of others) if (/<RemoveRuleDialog\b/.test(code(await readFile(f, "utf8")))) drawnBy += 1;
  if (drawnBy === 0) wrong.push("no file of the place draws RemoveRuleDialog");
  const removal = REMOVAL.exec(hooks);
  if (removal) wrong.push("HooksFace holds " + removal[0]);
  if (!asks(hooks).some((a) => /not removed/i.test(valueOf(en, a.key) ?? ""))) wrong.push("HooksFace says nowhere that hooks are not removed here");
  return verdict(wrong, "ConfirmDialog answers Remove and Keep, both messages say what is at stake and end with the hooks sentence word for word; the question is drawn by " + drawnBy + " file(s); HooksFace offers no removal and says hooks are not removed here");
});
