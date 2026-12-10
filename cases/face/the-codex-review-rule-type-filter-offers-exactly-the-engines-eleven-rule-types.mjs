// protects: src/modules/proving-views/codex-review/codexReviewShapes.ts, src/modules/proving-views/codex-review/CodexFilterBar.tsx, /opt/shadow-connector/core/estimating_codex/models.py
// writes: none
// Starting from the engine's RULE_TYPES in /opt/shadow-connector/core/estimating_codex/models.py (eleven today) -> the Codex review filter bar draws its rule type Select from CODEX_RULE_TYPES -> CODEX_RULE_TYPES in codexReviewShapes.ts names exactly those types, each once, and the filter bar builds its options from it after one all option.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const VIEW = path.join(ROOT, "src/modules/proving-views/codex-review");
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const viewFiles = () => fs.existsSync(VIEW) ? fs.readdirSync(VIEW).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => path.join(VIEW, f)) : [];

const MODELS = "/opt/shadow-connector/core/estimating_codex/models.py";
const strs = (s) => [...s.matchAll(/['"]([a-z_]+)['"]/g)].map((m) => m[1]);

runCase(async () => {
  const py = fs.readFileSync(MODELS, "utf8");
  const lines = py.split("\n");
  const at = lines.findIndex((l) => /^RULE_TYPES\b/.test(l));
  if (at < 0) return broken("models.py has no RULE_TYPES");
  const end = lines.findIndex((l, i) => i > at && /^\S/.test(l));
  const engine = strs(lines.slice(at, end < 0 ? undefined : end + 1).map((l) => l.replace(/#.*$/, "")).join("\n").replace(/^RULE_TYPES[^=]*=/, ""));
  if (engine.length === 0) return broken("models.py's RULE_TYPES names no type");
  const shapes = path.join(VIEW, "codexReviewShapes.ts");
  if (!fs.existsSync(shapes)) return broken("no codexReviewShapes.ts");
  const sm = stripComments(fs.readFileSync(shapes, "utf8")).match(/CODEX_RULE_TYPES\s*=\s*\[([\s\S]*?)\]/);
  if (!sm) return broken("codexReviewShapes.ts declares no CODEX_RULE_TYPES list");
  const ours = strs(sm[1]);
  const wrong = [];
  if (new Set(ours).size !== ours.length) wrong.push("CODEX_RULE_TYPES repeats a type");
  const missing = engine.filter((t) => !ours.includes(t)), extra = ours.filter((t) => !engine.includes(t));
  if (missing.length) wrong.push("missing " + missing.join(", "));
  if (extra.length) wrong.push("not the engine's " + extra.join(", "));
  const bar = path.join(VIEW, "CodexFilterBar.tsx");
  const barCode = fs.existsSync(bar) ? stripComments(fs.readFileSync(bar, "utf8")) : "";
  if (!/CODEX_RULE_TYPES\.map\(/.test(barCode)) wrong.push("CodexFilterBar.tsx builds no options from CODEX_RULE_TYPES");
  if (wrong.length) return broken(wrong.join("; ") + " (engine " + engine.length + ")");
  return held("the filter offers the engine's " + engine.length + " rule types: " + engine.join(", "));
});
