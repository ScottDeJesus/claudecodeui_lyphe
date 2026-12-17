// protects: src/modules/settings/tabs/agents-settings/sections/AgentCategoryContentSection.tsx, src/modules/settings/tabs/agents-settings/sections/content/SingleSessionContent.tsx
// writes: none
//
// Settings → Agents → Account for Claude is read as source → SingleSessionContent is mounted under RunnerModelContent with the agent chains, keys and Jev cards still drawn → its three child rows (cards, inline, auto) are drawn on the muted ground indented as Jev's scope rows are, and a child is held by the master only when its stored value is off, so a stored on can always be turned off.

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
const SECTION = "src/modules/settings/tabs/agents-settings/sections/AgentCategoryContentSection.tsx";
const CONTENT = "src/modules/settings/tabs/agents-settings/sections/content/SingleSessionContent.tsx";

runCase(async () => {
  const wrong = [];
  const section = await src(SECTION);
  const content = await src(CONTENT);
  if (section === null) return broken(SECTION + " is not on disk");
  if (content === null) return broken(CONTENT + " is not on disk");
  if (!/import\s+SingleSessionContent\s+from\s+['"]@\/modules\/settings\/tabs\/agents-settings\/sections\/content\/SingleSessionContent['"]/.test(section)) wrong.push("the section does not import SingleSessionContent");
  const at = (tag) => section.indexOf("<" + tag);
  for (const tag of ["AgentChainsContent", "RunnerModelContent", "ClaudeApiKeysContent", "JevContent"]) if (at(tag) < 0) wrong.push("the section no longer draws " + tag);
  if (at("SingleSessionContent") < 0) wrong.push("the section draws no SingleSessionContent");
  else if (at("SingleSessionContent") < at("RunnerModelContent")) wrong.push("SingleSessionContent is drawn above the runner rows");
  for (const scope of ["cards", "inline", "auto"]) if (!new RegExp("['\"`.]" + scope + "\\b").test(content)) wrong.push("the group names no '" + scope + "' scope");
  if (!content.includes("bg-muted/30") || !/\bpl-8\b/.test(content)) wrong.push("the child rows are not drawn as Jev's scope rows are (bg-muted/30, pl-8)");
  const disabled = [...content.matchAll(/disabled=\{([^}]*(?:\{[^}]*\}[^}]*)*)\}/g)].map((m) => m[1]);
  const gating = disabled.filter((e) => /master|gated|held/i.test(e));
  if (gating.length === 0) wrong.push("no switch is held by the master");
  for (const e of gating) if (!/stored|checked|value|\bon\b|\bisOn\b/i.test(e)) wrong.push("a switch is held by the master alone (a stored on could not be turned off): disabled={" + e.trim().slice(0, 60) + "}");
  if (/dangerouslySetInnerHTML/.test(content)) wrong.push("the group meets a raw-HTML sink");
  if (wrong.length > 0) return broken(say(wrong));
  return held("SingleSessionContent is mounted under RunnerModelContent, draws the three scopes on the muted ground and holds a child by the master only when its stored value is off");
});
