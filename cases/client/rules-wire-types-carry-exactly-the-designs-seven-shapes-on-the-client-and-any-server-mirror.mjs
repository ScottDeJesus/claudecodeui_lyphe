// protects: src/shared/rules-types.ts, server/shared/rules-types.ts
// writes: none
//
// The Rules wire types are the design's, exactly (rules-screen interface 5, written for the client in phase 4): RuleSourceId,
// WrittenRule, WrittenRuleSource, DocstoreRule, DocstoreRuleBody, HookRow and HookEvent, each compared as text with whitespace
// and a trailing separator set aside. The client file imports nothing from server/; where server/shared/rules-types.ts stands
// (the home the client mirrors) it carries the same seven shapes. Read as text; nothing is imported or run.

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

const norm = (s) => s.replace(/\s+/g, "").replace(/"/g, "'").replace(/[;,]\}/g, "}").replace(/^\|/, "");
const WANT = {
  RuleSourceId: "'claude' | 'rules' | 'requirements'",
  WrittenRule: "{ id: string; title: string; text: string; lines: number }",
  WrittenRuleSource: "{ id: RuleSourceId; path: string; missing: boolean; rules: WrittenRule[] }",
  DocstoreRule: "{ token: string; title: string; repo: string; packagePath: string; packageName: string; governs: string[] }",
  DocstoreRuleBody: "DocstoreRule & { body: string; updatedAt: string | null }",
  HookRow: "{ command: string; hook: string; matcher: string | null; timeout: number | null; summary: string | null }",
  HookEvent: "{ name: string; rows: HookRow[] }",
};

function rhs(text, name) {
  const m = new RegExp("export\\s+type\\s+" + name + "\\s*=").exec(text);
  if (!m) return null;
  let depth = 0;
  let out = "";
  for (let i = m.index + m[0].length; i < text.length; i += 1) {
    const c = text[i];
    if (c === "{") depth += 1;
    if (c === "}") depth -= 1;
    if (c === ";" && depth === 0) break;
    out += c;
  }
  return norm(out);
}

function compare(text, where, wrong) {
  for (const [name, want] of Object.entries(WANT)) {
    const got = rhs(text, name);
    if (got === null) wrong.push(where + " exports no type " + name);
    else if (got !== norm(want)) wrong.push(where + " " + name + " is " + got);
  }
}

runCase(async () => {
  const client = await source("src/shared/rules-types.ts");
  if (client === null) return broken("src/shared/rules-types.ts is not on disk");
  const wrong = [];
  compare(client, "client", wrong);
  if (/from\s+['"][^'"]*server[^'"]*['"]/.test(client)) wrong.push("the client file imports from server/");
  const server = await source("server/shared/rules-types.ts");
  if (server !== null) compare(server, "server", wrong);
  return verdict(wrong, "the client's seven wire types are the design's exactly" + (server === null ? " (no server mirror on disk yet)" : ", and the server mirror carries the same seven"));
});
