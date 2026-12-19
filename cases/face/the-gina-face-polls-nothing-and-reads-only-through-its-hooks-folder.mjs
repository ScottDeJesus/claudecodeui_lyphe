// protects: src/modules/daybook-feedback
// writes: none
// The Gina face's files as they stand -> searched for timers, fetches, event sources and wire imports -> no setInterval anywhere in the module; fetch, EventSource and the shared api appear only under hooks/ (its reads and its feed), never in a screen, so a read can be gated on the face being shown.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIR = path.join(ROOT, "src/modules/daybook-feedback");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [path.join(d, e.name)] : [])) : []);
const rel = (f) => path.relative(DIR, f);

runCase(async () => {
  const files = walk(DIR);
  if (files.length === 0) return broken("no file under src/modules/daybook-feedback");
  const wrong = [];
  for (const f of files) {
    const code = strip(fs.readFileSync(f, "utf8"));
    const inHooks = rel(f).split(path.sep)[0] === "hooks";
    if (/\bsetInterval\s*\(/.test(code)) wrong.push(rel(f) + " polls with setInterval");
    if (!inHooks && /\bfetch\s*\(|\bnew\s+EventSource\b|from\s*['"]@\/shared\/api['"]|\bapi\.daybookFeedback\b/.test(code)) wrong.push(rel(f) + " reads outside hooks/");
  }
  if (wrong.length) return broken(wrong.slice(0, 4).join("; "));
  return held(files.length + " files: no setInterval; every read or feed (if any) lives under hooks/");
});
