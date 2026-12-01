// protects: src/shared/api.ts
// writes: none
//
// The Rules screen's doors are spelt once, as api.rules beside api.schedules (rules-screen phase 5, interface 6): written(),
// removeWritten(source, id), docstore(), docstoreRow(token), retire(token), hooks(), links(), each one call of the file's get or del, on the
// paths the lane mounts at /api/rules. The block is lifted out of api.ts, its two type annotations dropped, and run with stand-in
// doors that answer the verb and the URL they were asked; nothing leaves the process.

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

const WANT = [
  ["written", [], "GET", "/api/rules/written"],
  ["removeWritten", ["rules", "a/b?c"], "DELETE", "/api/rules/written/rules/a%2Fb%3Fc"],
  ["removeWritten", ["claude", "0123456789ab-0"], "DELETE", "/api/rules/written/claude/0123456789ab-0"],
  ["docstore", [], "GET", "/api/rules/docstore"],
  ["docstoreRow", ["INV-26"], "GET", "/api/rules/docstore/INV-26"],
  ["retire", ["INV-26"], "DELETE", "/api/rules/docstore/INV-26"],
  ["hooks", [], "GET", "/api/rules/hooks"],
  ["links", [], "GET", "/api/rules/links"],
];
const MEMBERS = ["docstore", "docstoreRow", "hooks", "links", "removeWritten", "retire", "written"];

runCase(async () => {
  const text = await source("src/shared/api.ts");
  if (text === null) return broken("src/shared/api.ts is not on disk");
  const start = text.search(/\n  rules:\s*\{/);
  if (start === -1) return broken("api has no rules block");
  const js = blockAt(text, start).replace(/\b(\w+)\s*:\s*(?:RuleSourceId|string)\b/g, "$1");
  const door = (verb) => (url) => ({ verb, url });
  let rules;
  try {
    rules = new Function("get", "post", "put", "patch", "del", "return {" + js + "};")(door("GET"), door("POST"), door("PUT"), door("PATCH"), door("DELETE"));
  } catch (error) {
    return broken("api.rules does not read as plain calls of the file's doors: " + String(error.message).split("\n")[0]);
  }
  const wrong = [];
  const members = Object.keys(rules).sort();
  if (JSON.stringify(members) !== JSON.stringify(MEMBERS)) wrong.push("api.rules holds " + members.join(", ") + ", not " + MEMBERS.join(", "));
  for (const [name, args, verb, url] of WANT) {
    if (typeof rules[name] !== "function") continue;
    let got;
    try {
      got = rules[name](...args);
    } catch (error) {
      wrong.push(name + " threw: " + String(error.message).split("\n")[0]);
      continue;
    }
    if (!got || got.verb !== verb || got.url !== url) wrong.push(name + "(" + args.join(", ") + ") asks " + (got ? got.verb + " " + got.url : String(got)) + ", not " + verb + " " + url);
  }
  return verdict(wrong, "api.rules is the seven doors, each one get or del on its /api/rules path with its arguments encoded");
});
