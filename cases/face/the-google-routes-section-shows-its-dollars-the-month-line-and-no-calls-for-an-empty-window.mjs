// protects: src/modules/gemini-spend/GeminiRoutesSection.tsx
// writes: none
// The Google Routes section as it stands -> its source is read from disk -> its Rule is titled api.gemini.routes.title with the window's routes.cost_usd at its end, one line carries the month's billable and free requests and its dollars, a window with no callers and no processes draws EmptyState titled api.gemini.routes.empty, and a caller's failures mark is drawn only when its failures are above zero.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MOD = path.join(ROOT, "src/modules/gemini-spend");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const source = (file) => { const p = path.join(MOD, file); return fs.existsSync(p) ? strip(fs.readFileSync(p, "utf8")) : null; };
runCase(async () => {
  const code = source("GeminiRoutesSection.tsx");
  if (code === null) return broken("GeminiRoutesSection.tsx is not on disk");
  const lacks = [];
  const rules = [...code.matchAll(/<Rule\b([^>]*)>([\s\S]*?)<\/Rule>/g)];
  if (!rules.some((m) => /end=\{[^}]*routes\.cost_usd/.test(m[1]) && /api\.gemini\.routes\.title/.test(m[2]))) lacks.push("a Rule titled api.gemini.routes.title with routes.cost_usd at its end");
  if (!/billable_calls/.test(code) || !/free_calls/.test(code) || !/month\.cost_usd|\bcost_usd\b[^;]*month/.test(code.replace(/routes\.cost_usd/g, ""))) lacks.push("the month line (billable_calls, free_calls, month cost_usd)");
  if (!/<EmptyState\b[^>]*title=\{\s*t\(\s*['"]api\.gemini\.routes\.empty['"]/.test(code)) lacks.push("EmptyState titled api.gemini.routes.empty");
  if (!/callers\.length\s*===\s*0/.test(code)) lacks.push("the empty test on callers");
  if (!/failures\s*>\s*0/.test(code)) lacks.push("a failures mark guarded by failures > 0");
  if (!/api\.gemini\.routes\.failures/.test(code)) lacks.push("the failures words");
  if (lacks.length) return broken("the section lacks " + lacks.join("; "));
  return held("Rule with the window's dollars, the month line, No calls for an empty window, a failures mark only above zero");
});
