// protects: .verify/panel-fill.mjs, src/modules/accounts/utils/usageWindows.ts
// writes: none
// card-b-153-c-2645: commit fc0ab51b8 (2026-11-24) made windowPastReset draw a window past its reset with its figure
// unknown (percent null, drawn "—", no ring countdown). .verify/panel-fill.mjs keeps its own copy of that rule on purpose
// ("this is the oracle for windowPastReset"), and the c-2604 sweep left it holding the 11-03 rule: a past-reset week at 0%.
// This case reads the three places that copy lives — the header's week-reset shot line, the FALLBACK_CASES doc comment and
// runFallback's body — and fails, naming each, while any still says or expects 0% for a week past its reset. It also reads
// windowPastReset so a later change of the client's rule shows here as CANNOT RUN instead of a stale HELD.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const read = (rel) => {
  try { return fs.readFileSync(path.join(REPO, rel), "utf8"); } catch (error) { return cannotRun(`${rel} would not read: ${error.message}`); }
};

runCase(async () => {
  const probe = read(".verify/panel-fill.mjs");
  const client = read("src/modules/accounts/utils/usageWindows.ts");

  const rule = client.indexOf("windowPastReset");
  if (rule < 0) return cannotRun("usageWindows.ts: windowPastReset is gone — the oracle in panel-fill.mjs has nothing to restate");
  if (!/percent:\s*null/.test(client)) return cannotRun("usageWindows.ts: no `percent: null` left — the client's past-reset rule changed; re-judge this case");

  const headerAt = probe.indexOf("panel-fill-week-reset-panel");
  const importAt = probe.indexOf("\nimport ");
  if (headerAt < 0 || importAt < headerAt) return cannotRun("panel-fill.mjs: the header's panel-fill-week-reset-panel shot line is gone");
  const header = probe.slice(headerAt, importAt);

  const casesAt = probe.indexOf("const FALLBACK_CASES");
  const docAt = probe.lastIndexOf("/**", casesAt);
  if (casesAt < 0 || docAt < 0) return cannotRun("panel-fill.mjs: FALLBACK_CASES or its doc comment is gone");
  const doc = probe.slice(docAt, casesAt);

  const bodyAt = probe.indexOf("async function runFallback");
  const bodyEnd = probe.indexOf("\n}\n", bodyAt);
  if (bodyAt < 0 || bodyEnd < 0) return cannotRun("panel-fill.mjs: runFallback is gone");
  const body = probe.slice(bodyAt, bodyEnd);

  const fails = [];
  if (/draws 0%/.test(header)) fails.push("panel-fill.mjs header: the week-reset shot line still says it 'draws 0%'");
  if (!/unknown|—/.test(header)) fails.push("panel-fill.mjs header: the week-reset shot line does not say the figure is unknown (—)");
  if (/0% used/.test(doc)) fails.push("panel-fill.mjs FALLBACK_CASES comment: still says a past-reset window is '0% used'");
  if (!/unknown/i.test(doc)) fails.push("panel-fill.mjs FALLBACK_CASES comment: does not say a past-reset window's figure is unknown");
  if (/weekReset\s*\?\s*0\b/.test(body)) fails.push("panel-fill.mjs runFallback: still expects `weekReset ? 0` (a past-reset week drawn at 0%)");
  if (/past its reset as 0%/.test(body)) fails.push("panel-fill.mjs runFallback: a check still words a past-reset week 'as 0%'");
  if (!/—|\\u2014/.test(body)) fails.push("panel-fill.mjs runFallback: expects no unknown words '—' for the week-reset frame");

  if (fails.length) return broken(`${fails.length} place(s) of the panel-fill oracle still hold the 11-03 0% rule: ${fails.join(" | ")}`);
  return held("panel-fill.mjs's header, FALLBACK_CASES comment and runFallback expect a week past its reset drawn unknown (—), never 0%");
});