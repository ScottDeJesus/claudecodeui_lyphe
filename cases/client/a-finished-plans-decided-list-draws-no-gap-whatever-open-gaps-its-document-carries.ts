// protects: src/modules/dispatcher/PlanDecided.tsx, src/modules/dispatcher/PlanFace.tsx, src/modules/i18n/locales/en/common.json
// writes: none
//
// gaps-finish-in-the-feature, phase 6: a feature is done only with nothing standing, so a finished plan's card speaks of
// no gap. PlanDecided, the card's Decided-for-you list, is rendered for a complete plan with no decided rows whose
// document still carries an open_gaps list (a stale document, or a house that said it before this change): it draws
// nothing at all. And en/common.json's dispatcher keys hold no gap word for anything to draw.
//
// The piece is imported in node, its stylesheets answered empty, window and an empty localStorage stood in, and rendered
// to static markup with React's server renderer over en/common.json through i18next. The plan is handed as plan=, the
// seam's prop; a rename is a change to how this case finds the piece, never to what it checks.

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PIECE = path.join(REPO, "src/modules/dispatcher/PlanDecided.tsx");
const LOCALE = path.join(REPO, "src/modules/i18n/locales/en/common.json");
const GAPS = [
  { task: "Athena case task", title: "athena-case-gap a finding that stood at the ceiling", ticket: 4242, priority: "high" },
  { task: "Athena case task two", title: "athena-case-gap a second finding", ticket: 4243, priority: "medium" },
];
const PLAN = { name: "athena-case-finished-plan", title: "Athena case feature", status: "complete", phases: [], events: [], decided: [], open_gaps: GAPS };
const GAP_WORD = /\bgaps?\b/i;
const firstLine = (error: unknown): string => String((error as Error)?.message ?? error).split("\n")[0];
const textOf = (html: string): string => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

/** Every key path and string under one locale subtree that names a gap. */
function gapWords(node: unknown, at: string, found: string[]): string[] {
  if (typeof node === "string") { if (GAP_WORD.test(node) || GAP_WORD.test(at.split(".").pop() ?? "")) found.push(at + " = " + node.slice(0, 60)); }
  else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) gapWords(v, at + "." + k, found);
  return found;
}

runCase(async () => {
  if (!existsSync(PIECE)) return broken("src/modules/dispatcher/PlanDecided.tsx is not on disk");
  register(
    "data:text/javascript," +
      encodeURIComponent("export async function load(url, context, next) { if (/\\.(css|svg|png)(\\?|$)/.test(url)) return { format: 'module', source: 'export default {}', shortCircuit: true }; return next(url, context); }"),
  );
  const kept = new Map<string, string>();
  (globalThis as any).window ??= globalThis;
  (globalThis as any).localStorage ??= {
    getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, String(v)); },
    removeItem: (k: string) => { kept.delete(k); }, clear: () => kept.clear(), key: () => null, length: 0,
  };
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const i18n = (await import("i18next")).default;
  const { initReactI18next } = await import("react-i18next");
  const en = JSON.parse(await readFile(LOCALE, "utf8"));
  await i18n.use(initReactI18next).init({ lng: "en", fallbackLng: "en", defaultNS: "common", ns: ["common"], resources: { en: { common: en } }, interpolation: { escapeValue: false }, react: { useSuspense: false } });
  let mod: any;
  try { mod = await import(pathToFileURL(PIECE).href); } catch (error) { return broken("PlanDecided.tsx would not load: " + firstLine(error)); }
  const Piece = mod.PlanDecided ?? mod.default;
  if (Piece == null) return broken("PlanDecided.tsx exports no PlanDecided");
  const wrong: string[] = [];
  let html = "";
  try { html = renderToStaticMarkup(createElement(Piece, { plan: PLAN } as never)); } catch (error) { wrong.push("a complete plan carrying open_gaps makes it throw: " + firstLine(error)); }
  const text = textOf(html);
  if (html.trim() !== "") wrong.push('a complete plan with no decided rows and a stray open_gaps still draws "' + (text || html).slice(0, 100) + '"');
  if (text.includes("athena-case-gap") || /4242|4243/.test(text)) wrong.push("a gap's title or ticket is drawn");
  const words = gapWords(en.dispatcher ?? {}, "dispatcher", []);
  if (words.length > 0) wrong.push("en/common.json names a gap under dispatcher: " + words.slice(0, 3).join(" | "));
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("a complete plan carrying two open_gaps drew nothing, and no dispatcher key in en/common.json names a gap");
});
