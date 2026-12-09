// protects: src/modules/proving-views/shadow-scoreboard/, src/modules/proving-views/ProvingTrouble.tsx
// writes: none
// Starting from a scoreboard or job read that brings no answer -> the Shadow scoreboard view draws its trouble -> a
// file of src/modules/proving-views/shadow-scoreboard/ imports ProvingTrouble from the face's own
// src/modules/proving-views/ProvingTrouble.tsx (on disk) and renders it with subject "scoreboard" for the scoreboard
// read and with subject "job" for the job read, so a failed read is the face's warn banner with Try again, never an
// empty list.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const FACE = path.join(ROOT, "src/modules/proving-views");
const FOLDER = path.join(FACE, "shadow-scoreboard");
const filesUnder = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(String) : [])
  .filter((f) => /\.(tsx?|mjs)$/.test(f)).map((f) => path.join(dir, f));

runCase(async () => {
  const root = path.join(FOLDER, "ShadowScoreboardView.tsx");
  if (!fs.existsSync(root)) return broken("src/modules/proving-views/shadow-scoreboard/ShadowScoreboardView.tsx is not on disk");
  const trouble = path.join(FACE, "ProvingTrouble.tsx");
  if (!fs.existsSync(trouble)) return broken("src/modules/proving-views/ProvingTrouble.tsx is not on disk");
  const drawn = { scoreboard: null, job: null };
  const wrong = [];
  for (const f of filesUnder(FOLDER)) {
    const text = fs.readFileSync(f, "utf8");
    if (!/<ProvingTrouble[\s>\/]/.test(text)) continue;
    const rel = path.relative(ROOT, f);
    const m = text.match(/import\s*\{[^}]*\bProvingTrouble\b[^}]*\}\s*from\s*['"]([^'"]+)['"]/);
    if (!m) { wrong.push(rel + " renders ProvingTrouble and does not import it"); continue; }
    const spec = m[1];
    const target = spec.startsWith("@/") ? path.join(ROOT, "src", spec.slice(2)) : path.resolve(path.dirname(f), spec);
    if (target.replace(/\.tsx?$/, "") !== trouble.replace(/\.tsx$/, "")) { wrong.push(rel + " takes ProvingTrouble from " + spec + ", not the face's own"); continue; }
    for (const s of text.matchAll(/<ProvingTrouble\b[^>]*\bsubject="(scoreboard|job)"/g)) drawn[s[1]] = drawn[s[1]] || rel;
  }
  if (wrong.length) return broken(wrong.slice(0, 6).join("; "));
  const missing = Object.entries(drawn).filter(([, f]) => !f).map(([s]) => s);
  if (missing.length) return broken("no file of the view renders the face's ProvingTrouble for the " + missing.join(" read or the ") + " read");
  return held("the scoreboard read's trouble is drawn in " + drawn.scoreboard + " and the job read's in " + drawn.job + ", each by the face's own ProvingTrouble");
});
