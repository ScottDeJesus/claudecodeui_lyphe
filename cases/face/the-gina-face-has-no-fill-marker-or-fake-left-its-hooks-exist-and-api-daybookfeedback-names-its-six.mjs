// protects: src/modules/daybook-feedback, src/shared/api.ts
// writes: none
//
// The Gina module's scaffold is filled: no FILL: marker is left anywhere under src/modules/daybook-feedback, nothing imports
// gina-fake and the file is gone, hooks/useNotesRead.ts and hooks/useNoteActs.ts exist beside utils/ginaWords.ts, api.daybookFeedback
// in src/shared/api.ts holds notes, note, feedUrl, fileBug, makeFeature and setAside, every call aimed at /api/daybook-feedback,
// and every file of the module stays under 300 lines. Read from disk; nothing is run or written.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIR = path.join(ROOT, "src/modules/daybook-feedback");
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

runCase(async () => {
  const files = walk(DIR).filter((f) => /\.(ts|tsx)$/.test(f));
  const rel = (f) => path.relative(ROOT, f);
  const problems = [];
  for (const f of files) {
    const text = fs.readFileSync(f, "utf8");
    if (/\bFILL:/.test(text)) problems.push(`${rel(f)} still holds a FILL: marker`);
    if (/gina-fake/.test(text) && !/gina-fake\.ts$/.test(f)) problems.push(`${rel(f)} still imports gina-fake`);
    const lines = text.split("\n").length;
    if (lines >= 300) problems.push(`${rel(f)} is ${lines} lines (limit: under 300)`);
  }
  if (files.some((f) => /gina-fake\.ts$/.test(f))) problems.push("src/modules/daybook-feedback/gina-fake.ts is still there");
  for (const need of ["hooks/useNotesRead.ts", "hooks/useNoteActs.ts", "utils/ginaWords.ts"]) {
    if (!fs.existsSync(path.join(DIR, need))) problems.push(`src/modules/daybook-feedback/${need} does not exist`);
  }
  const api = fs.readFileSync(path.join(ROOT, "src/shared/api.ts"), "utf8");
  const at = api.indexOf("daybookFeedback: {");
  if (at < 0) problems.push("src/shared/api.ts has no api.daybookFeedback");
  else {
    const block = api.slice(at, api.indexOf("\n  },", at) + 5);
    for (const member of ["notes", "note", "feedUrl", "fileBug", "makeFeature", "setAside"]) {
      if (!new RegExp(`\\b${member}\\s*:`).test(block)) problems.push(`api.daybookFeedback has no ${member}`);
    }
    const aimed = (block.match(/\/api\/daybook-feedback\//g) || []).length;
    if (aimed < 6) problems.push(`api.daybookFeedback aims ${aimed} call(s) at /api/daybook-feedback/, not six`);
  }
  if (problems.length) return broken(problems.join(" | "));
  return held(`${files.length} files read: no FILL:, no fake, the hooks stand, api.daybookFeedback names its six calls, all under 300 lines`);
});