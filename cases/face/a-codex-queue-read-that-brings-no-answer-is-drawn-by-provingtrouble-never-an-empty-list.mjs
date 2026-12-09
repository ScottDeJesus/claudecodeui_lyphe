// protects: src/modules/proving-views/codex-review, src/modules/proving-views/ProvingTrouble.tsx
// writes: none
// Starting from a queue read that brought no answer -> the Codex review view draws its trouble state -> a file of src/modules/proving-views/codex-review/ imports ProvingTrouble from the module's ProvingTrouble.tsx and draws it with trouble, subject and onRetry, so a failed read is never drawn as the empty-after-filter state.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const VIEW = path.join(ROOT, "src/modules/proving-views/codex-review");
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const viewFiles = () => fs.existsSync(VIEW) ? fs.readdirSync(VIEW).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => path.join(VIEW, f)) : [];

runCase(async () => {
  const files = viewFiles();
  if (files.length === 0) return broken("no file under src/modules/proving-views/codex-review");
  const hits = [];
  for (const f of files) {
    const code = stripComments(fs.readFileSync(f, "utf8"));
    if (!/import\s*\{[^}]*\bProvingTrouble\b[^}]*\}\s*from\s*['"]@\/modules\/proving-views\/ProvingTrouble['"]/.test(code)) continue;
    for (const m of code.matchAll(/<ProvingTrouble\b([^>]*)\/?>/g)) if (/\btrouble=/.test(m[1]) && /\bsubject=/.test(m[1]) && /\bonRetry=/.test(m[1])) hits.push(path.basename(f));
  }
  if (hits.length === 0) return broken("no codex-review file draws <ProvingTrouble trouble subject onRetry> imported from the module's ProvingTrouble");
  return held("ProvingTrouble drawn with trouble, subject and onRetry in " + [...new Set(hits)].join(", "));
});
