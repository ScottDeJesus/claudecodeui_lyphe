// protects: src/modules/gemini-spend/GeminiTotal.tsx
// writes: none
// GeminiTotal as it stands -> its source is read from disk -> the large figure (the total and the size="lg" Readout) never names the Routes answer, and a Readout titled api.gemini.routes.title draws routes.cost_usd with the calls and kept under it, null (the unknown dash) and the no-answer note when the Routes door did not answer.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MOD = path.join(ROOT, "src/modules/gemini-spend");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const source = (file) => { const p = path.join(MOD, file); return fs.existsSync(p) ? strip(fs.readFileSync(p, "utf8")) : null; };
const readouts = (code) => [...code.matchAll(/<Readout\b([\s\S]*?)\/>/g)].map((m) => m[1]);

runCase(async () => {
  const code = source("GeminiTotal.tsx");
  if (code === null) return broken("GeminiTotal.tsx is not on disk");
  const total = /const\s+total\s*=([^;]*);/.exec(code);
  if (!total) return broken("GeminiTotal has no `const total = ...;`");
  if (/\broutes\b/i.test(total[1])) return broken("the total adds Routes: " + total[1].trim());
  const all = readouts(code);
  const large = all.find((p) => /size=["']lg["']/.test(p));
  if (!large) return broken("no size=\"lg\" Readout");
  if (/\broutes\b/.test(large)) return broken("the large Readout names routes");
  const series = all.find((p) => /label=\{\s*t\(\s*['"]api\.gemini\.routes\.title['"]\s*\)\s*\}/.test(p));
  if (!series) return broken("no Readout labelled t('api.gemini.routes.title') beside the series");
  const value = /value=\{([\s\S]*?)\}\s*(?:note|unknownLabel|change|label)=/.exec(series)?.[1] ?? "";
  const lacks = [];
  if (!/routes\.cost_usd/.test(value) || !/\bnull\b/.test(value)) lacks.push("value: routes.cost_usd, null when unanswered");
  if (!/routes\.calls/.test(series) || !/routes\.kept/.test(series)) lacks.push("note: calls and kept");
  if (!/noAnswer|api\.gemini\.total\.noAnswer/.test(series)) lacks.push("the no-answer note");
  if (!/unknownLabel=/.test(series)) lacks.push("unknownLabel");
  if (lacks.length) return broken("the Google Routes series lacks " + lacks.join("; "));
  return held("total and large figure name no routes; the Google Routes series draws cost_usd, calls and kept, the dash and no-answer note when down");
});
