// protects: src/modules/cerberus/fixes/FixesView.tsx, src/modules/cerberus/hooks/useCerberusFix.ts
// writes: none
// THE FIXES PAGE'S ROW REACHES ITS EDITOR. docstore govern, asked for the rows of a write to FixesView.tsx, serves a row whose
// body says the page reads GET /api/cerberus/fix through useCerberusFix and again on the dispatcher_state frame; and no row
// governing that file is still titled a scaffold or names fixFakes, the stand-in the fill deleted (healed means deleted).
// Read with the docstore verbs, never written.

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import os from "node:os";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;

const codeOf = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

function read(rel) {
  try { return fs.readFileSync(path.join(ROOT, rel), "utf8"); } catch { return null; }
}

function sourcesUnder(rel, found = []) {
  let entries = [];
  try { entries = fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true }); } catch { return found; }
  for (const entry of entries) {
    const r = rel + "/" + entry.name;
    if (entry.isDirectory()) sourcesUnder(r, found);
    else if (/\.(ts|tsx)$/.test(entry.name)) found.push(r);
  }
  return found;
}


const DOCSTORE = path.join(os.homedir(), ".claude/scripts/docstore");
const FILE = path.join(ROOT, "src/modules/cerberus/fixes/FixesView.tsx");
const ds = (args) => execFileSync(DOCSTORE, args, { encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "pipe"] });

runCase(async () => {
  let tokens;
  try {
    tokens = ds(["govern", FILE, "--touch", "write", "--limit", "60", "--text"]).split("\n").map((line) => line.split(" ")[0]).filter((t) => /^(MAN|INV)-\d+$/.test(t));
  } catch (error) {
    return broken("docstore govern did not answer: " + String(error.message).split("\n")[0]);
  }
  const says = [];
  const wrong = [];
  for (const token of [...new Set(tokens)]) {
    let text = "";
    try { text = ds(["get", token, "--text"]); } catch { continue; }
    const title = text.split("\n")[0];
    if (text.includes("/api/cerberus/fix") && text.includes("useCerberusFix") && text.includes("dispatcher_state")) says.push(token);
    if (/scaffold/i.test(title)) wrong.push(token + " is still titled a scaffold");
    if (/fixFakes/.test(text)) wrong.push(token + " still names fixFakes");
  }
  if (says.length === 0) wrong.push("no row served for a write to FixesView.tsx says the page reads GET /api/cerberus/fix through useCerberusFix and on dispatcher_state (" + tokens.length + " rows served)");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held(says.join(", ") + " says the live read, served for a write to FixesView.tsx; no governing row is a scaffold or names fixFakes");
});
