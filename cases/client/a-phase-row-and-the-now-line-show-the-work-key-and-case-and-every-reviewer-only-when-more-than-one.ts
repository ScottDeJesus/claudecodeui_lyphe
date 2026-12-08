// protects: src/modules/dispatcher/PlanPhaseRow.tsx, src/modules/dispatcher/PlanNow.tsx, src/modules/dispatcher/crewWords.ts, src/shared/types.ts
// writes: none
//
// The crew on the plan card (modular-pipelines--settings-row, phase 2): the phase row and the Now line show the type's
// key (and case) beside the builder, and every reviewer where more than one sits; a phase cut before types draws as it
// always drew. Both pieces are imported in node, stylesheets answered empty, window and localStorage stood in, and
// rendered to static markup over en/common.json. Props are the seams' own (phase= for the row, plan= for the Now line).
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ROW = path.join(REPO, "src/modules/dispatcher/PlanPhaseRow.tsx");
const NOW = path.join(REPO, "src/modules/dispatcher/PlanNow.tsx");
const LOCALE = path.join(REPO, "src/modules/i18n/locales/en/common.json");
const firstLine = (e: unknown): string => String((e as Error)?.message ?? e).split("\n")[0];
const textOf = (html: string): string => html.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const phase = (key: string, extra: Record<string, unknown> = {}) => ({
  key, position: 2, title: "Athena crew case", assignee: "hephaestus", status: "running", chain_id: "chain-athena-case-crew-" + key,
  done_at: null, waits_on: [], busy: true, stalled: null, rounds: 0, cost_usd: 0, paid_vendor: null, tokens: 0, tokens_in: 0,
  tokens_out: 0, tokens_cache_read: null, ruling: null, waiting: null, start_here: [], stages: [], ...extra,
});
const TYPED = { work: "screen", case: "new-flow", reviewers: ["athena", "argus"], crew_by: "script" };
const plan = (ph: unknown) => ({ name: "athena-case-crew", title: "Athena case feature", status: "live", events: [], completed_at: null, phases: [ph] });

runCase(async () => {
  if (!existsSync(ROW) || !existsSync(NOW)) return broken("PlanPhaseRow.tsx or PlanNow.tsx is not on disk");
  register("data:text/javascript," + encodeURIComponent("export async function load(url, context, next) { if (/\\.(css|svg|png)(\\?|$)/.test(url)) return { format: 'module', source: 'export default {}', shortCircuit: true }; return next(url, context); }"));
  const kept = new Map<string, string>();
  (globalThis as any).window ??= globalThis;
  (globalThis as any).localStorage ??= { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, String(v)); }, removeItem: (k: string) => { kept.delete(k); }, clear: () => kept.clear(), key: () => null, length: 0 };
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const i18n = (await import("i18next")).default;
  const { initReactI18next } = await import("react-i18next");
  const en = JSON.parse(await readFile(LOCALE, "utf8"));
  await i18n.use(initReactI18next).init({ lng: "en", fallbackLng: "en", defaultNS: "common", ns: ["common"], resources: { en: { common: en } }, interpolation: { escapeValue: false }, react: { useSuspense: false } });
  let rowMod: any; let nowMod: any;
  try { rowMod = await import(pathToFileURL(ROW).href); nowMod = await import(pathToFileURL(NOW).href); }
  catch (e) { return cannotRun("PlanPhaseRow.tsx or PlanNow.tsx would not load: " + firstLine(e)); }
  const Row = rowMod.PlanPhaseRow ?? rowMod.default; const Now = nowMod.PlanNow ?? nowMod.default;
  if (Row == null || Now == null) return cannotRun("PlanPhaseRow.tsx or PlanNow.tsx exports no piece");
  const wrong: string[] = [];
  const draw = (what: string, f: () => string): string => { try { return f(); } catch (e) { wrong.push(what + " threw: " + firstLine(e)); return ""; } };
  const row = (ph: unknown) => draw("the row", () => renderToStaticMarkup(createElement(Row, { phase: ph } as never)));
  const now = (ph: unknown) => draw("the Now line", () => renderToStaticMarkup(createElement(Now, { plan: plan(ph) } as never)));

  const typedRow = row(phase("typed", TYPED));
  if (!textOf(typedRow).includes("screen · new-flow")) wrong.push("the row of a typed phase does not show screen · new-flow");
  if (!textOf(typedRow).includes("athena + argus")) wrong.push("the row of a phase with two reviewers does not show athena + argus");
  const oneRow = row(phase("one", { work: "port", case: null, reviewers: ["athena"], crew_by: "odysseus" }));
  if (!textOf(oneRow).includes("port")) wrong.push("the row of a phase typed port with no case does not show port");
  if (/data-phase-reviewers/.test(oneRow) || textOf(oneRow).includes("athena")) wrong.push("the row of a phase with one reviewer still draws a reviewer line");
  const bareRow = row(phase("bare"));
  const nullRow = row(phase("bare", { work: null, case: null, reviewers: [], crew_by: null }));
  if (bareRow !== nullRow) wrong.push("a phase without the crew keys draws other markup than one with them null and []");
  if (/data-phase-work|data-phase-reviewers/.test(bareRow) || textOf(bareRow).includes("screen")) wrong.push("a phase without the crew keys draws a work or reviewer mark");

  const typedNow = textOf(now(phase("typed", TYPED)));
  if (!typedNow.includes("screen · new-flow")) wrong.push("the Now line of a typed phase does not show screen · new-flow (read: " + typedNow.slice(0, 120) + ")");
  if (!typedNow.includes("athena + argus")) wrong.push("the Now line of a phase with two reviewers does not show athena + argus");
  const bareNow = textOf(now(phase("bare")));
  if (!bareNow.includes("hephaestus")) wrong.push("the Now line of an untyped running phase does not name its builder (read: " + bareNow.slice(0, 120) + ")");
  if (bareNow.includes("screen") || bareNow.includes(" + ")) wrong.push("the Now line of an untyped phase draws a work or reviewer word");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("row and Now line show screen · new-flow and athena + argus; one reviewer draws no line; an untyped phase draws as a nulled one, with no crew");
});
