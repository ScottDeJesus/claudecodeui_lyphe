// protects: src/modules/gemini-spend/GeminiUsagePanel.tsx
// writes: none
// The Gemini panel as it stands -> its source is read from disk -> its one empty state is gated on all three doors' sentences at once (connector, meter and routes joined by && alone), an answered Routes door draws GeminiRoutesSection and a down one draws GeminiDoorDown section="routes" with a retry press in that same place, so one or two doors down never hide the rest.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MOD = path.join(ROOT, "src/modules/gemini-spend");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const source = (file) => { const p = path.join(MOD, file); return fs.existsSync(p) ? strip(fs.readFileSync(p, "utf8")) : null; };
runCase(async () => {
  const code = source("GeminiUsagePanel.tsx");
  if (code === null) return broken("GeminiUsagePanel.tsx is not on disk");
  const all = /const\s+allDown\s*=([^;]*);/.exec(code);
  if (!all) return broken("the panel has no `const allDown = ...;`");
  const expr = all[1];
  const lacks = ["connector", "meter", "routes"].filter((door) => !new RegExp(door, "i").test(expr));
  if (lacks.length) return broken("allDown does not name the " + lacks.join(" and ") + " door: " + expr.trim());
  if (/\|\|/.test(expr)) return broken("allDown is an || — one door down would empty the view: " + expr.trim());
  if (!/<GeminiRoutesSection\b[^>]*routes=/.test(code)) return broken("the panel never draws <GeminiRoutesSection routes=...>");
  const downs = [...code.matchAll(/<GeminiDoorDown\b([\s\S]*?)\/>/g)].map((m) => m[1]);
  const routesDown = downs.find((p) => /section=["']routes["']/.test(p));
  if (!routesDown) return broken("no <GeminiDoorDown section=\"routes\"> for a Routes door that did not answer");
  if (!/onRetry=\{/.test(routesDown) || !/sentence=\{/.test(routesDown)) return broken("the Routes down place lacks its sentence or its retry press");
  if (downs.filter((p) => !/section=["']routes["']/.test(p)).length < 2) return broken("the connector's and CloudCLI's down places are not both drawn");
  return held("allDown joins the three doors by &&; Routes draws its section when answered, GeminiDoorDown section=routes with sentence and onRetry when down");
});
