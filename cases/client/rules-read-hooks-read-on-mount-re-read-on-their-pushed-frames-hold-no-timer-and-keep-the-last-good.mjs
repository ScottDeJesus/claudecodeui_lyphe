// protects: src/modules/rules/hooks/useWrittenRules.ts, src/modules/rules/hooks/useDocstoreRules.ts, src/modules/rules/hooks/useHookRows.ts, src/modules/rules/hooks/useRuleLinks.ts, src/modules/rules/hooks/useRulesRead.ts
// writes: none
//
// The Rules faces read as useSchedules does (rules-screen phase 5, interface 6 and constraint 9): one read on mount, never on a
// timer; the written face is told again by rules_changed and memory_changed, the DocStore face by rules_changed, through
// useServerFrame; a failed read keeps the rows it had and gives the door's sentence beside them. Read as source: the frame kinds
// each hook hands useServerFrame, the door each reads, every file of the module for a clock, and each catch of the read hooks
// (and of the rules hooks they import) for a setter other than the error's.

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const RULES = path.join(REPO, "src/modules/rules");
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
async function source(rel) {
  try {
    return await readFile(path.join(REPO, rel), "utf8");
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
// The text inside the first { at or after from, braces matched.
function blockAt(text, from) {
  const open = text.indexOf("{", from);
  if (open < 0) return "";
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}") {
      depth--;
      if (depth === 0) return text.slice(open + 1, i);
    }
  }
  return text.slice(open + 1);
}
const verdict = (wrong, said) => (wrong.length > 0 ? broken(wrong.slice(0, 8).join("; ") + (wrong.length > 8 ? " (+" + (wrong.length - 8) + ")" : "")) : held(said));

function frameKinds(text) {
  const call = /useServerFrame\(\s*(\[[^\]]*\]|[A-Za-z_$][\w$]*)/.exec(text);
  if (!call) return null;
  let list = call[1];
  if (!list.startsWith("[")) {
    const decl = new RegExp("const\\s+" + list + "\\b[^=]*=\\s*(\\[[^\\]]*\\])").exec(text);
    if (!decl) return null;
    list = decl[1];
  }
  return Array.from(list.matchAll(/['"]([\w-]+)['"]/g), (m) => m[1]).sort();
}
const DOORS = { useWrittenRules: "written", useDocstoreRules: "docstore", useHookRows: "hooks", useRuleLinks: "links" };
const FRAMES = { useWrittenRules: ["memory_changed", "rules_changed"], useDocstoreRules: ["rules_changed"] };

runCase(async () => {
  const wrong = [];
  const readers = new Map();
  for (const name of Object.keys(DOORS)) {
    const text = await source("src/modules/rules/hooks/" + name + ".ts");
    if (text === null) return broken("src/modules/rules/hooks/" + name + ".ts is not on disk");
    readers.set(name, code(text));
  }
  for (const [name, door] of Object.entries(DOORS)) {
    if (!new RegExp("api\\.rules\\." + door + "\\(").test(readers.get(name))) wrong.push(name + " does not read api.rules." + door + "()");
  }
  for (const [name, want] of Object.entries(FRAMES)) {
    const got = frameKinds(readers.get(name));
    if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(name + " re-reads on " + JSON.stringify(got) + ", not " + JSON.stringify(want));
    if (!/import\s*\{[^}]*\buseServerFrame\b[^}]*\}\s*from\s*['"]@\/shared\/hooks\/useServerFrame['"]/.test(readers.get(name))) wrong.push(name + " does not take useServerFrame from @/shared/hooks/useServerFrame");
  }
  for (const file of (await filesUnder(RULES)).filter((f) => /\.(ts|tsx)$/.test(f))) {
    const rel = path.relative(REPO, file);
    const text = code(await readFile(file, "utf8"));
    if (/\bsetInterval\s*\(/.test(text)) wrong.push(rel + " sets an interval");
    if (/\b(chokidar|fs\.watch|watchFile|EventSource)\b/.test(text)) wrong.push(rel + " watches on its own");
    if (rel.includes("/hooks/") && /\bsetTimeout\s*\(/.test(text)) wrong.push(rel + " sets a timeout");
  }
  // The read hooks and every rules hook they import: where the rows live in useState, a catch sets nothing but its error.
  const named = new Set(Object.keys(DOORS));
  for (const text of readers.values()) for (const m of text.matchAll(/from\s*['"]@\/modules\/rules\/hooks\/(\w+)['"]/g)) named.add(m[1]);
  let holders = 0;
  let refusal = false;
  for (const name of named) {
    const raw = await source("src/modules/rules/hooks/" + name + ".ts");
    if (raw === null) continue;
    const text = code(raw);
    if (/\brefusalSentence\b/.test(text)) refusal = true;
    if (!/\buseState\b/.test(text)) continue;
    holders++;
    for (const m of text.matchAll(/\bcatch\b/g)) {
      const block = blockAt(text, m.index);
      const setter = /\b(set(?!\w*(?:Error|Loading|Busy|Refusal))\w*)\s*\(/.exec(block);
      if (setter) wrong.push(name + "'s catch calls " + setter[1] + ", not only its error");
    }
  }
  if (holders === 0) wrong.push("no read hook of the rules holds its rows in useState");
  if (!refusal) wrong.push("no read hook of the rules gives the door's refusalSentence");
  return verdict(wrong, "written re-reads on rules_changed + memory_changed, docstore on rules_changed, through useServerFrame; hooks reads once; no interval, watcher or hook timeout; a failed read sets only its error");
});
