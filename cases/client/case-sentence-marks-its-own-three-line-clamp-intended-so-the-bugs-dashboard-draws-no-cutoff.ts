// protects: src/modules/test-suite/CaseSentence.tsx, src/modules/test-suite/index.ts, src/modules/kanban/dashboard/DashboardCases.tsx
// writes: none
//
// A SHUT CASE SENTENCE MARKS ITS OWN CUT (card: the Bugs dashboard wrongly reports ten shortened case sentences as
// problems). CaseSentence holds a case's sentence to three lines on purpose, its whole one press away. web-walk's cutoff
// check takes a cut as meant only when the element carries data-cut="intended" (hooks/web_walk/node/checks/cutoff.mjs
// INTENDED_MARK); the mark used to be left to callers, and DashboardCases draws CaseSentence bare (its "Yours to look
// at" and Regression cases rows), so every cut sentence on the Bugs dashboard counted as an offender. The mark belongs
// on the clamped paragraph itself, as CaseSheet does with its four-line cut, and nothing else drawn changes.
//
// The test-suite barrel is imported in node and CaseSentence rendered shut over en/common.json: its line-clamp-3
// paragraph must carry the mark with its classes, fits state and text unchanged and no press drawn; DashboardCases.tsx
// is read for its CaseSentence draws and the import that names the barrel. Nothing leaves the process.

import { readFile } from "node:fs/promises";
import { register } from "node:module";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const BARREL = new URL("../../src/modules/test-suite/index.ts", import.meta.url);
const DASHBOARD = new URL("../../src/modules/kanban/dashboard/DashboardCases.tsx", import.meta.url);
const LOCALE = new URL("../../src/modules/i18n/locales/en/common.json", import.meta.url);
const MARK = 'data-cut="intended"';
const SENTENCE =
  "When a board is switched off while one of its cards still waits in the queue the dispatcher is told stopped exactly once and the card keeps its place " +
  "so that a reader who opens the board again finds every card where it was and no second word was ever sent for the same card on the same board today";
const SHUT_CLASSES = ["break-words", "text-sm", "leading-snug", "text-foreground", "line-clamp-3"];

const firstLine = (e: unknown): string => String((e as { message?: unknown })?.message ?? e).split("\n")[0];
const classesOf = (tag: string): string[] => ((tag.match(/class="([^"]*)"/) ?? [])[1] ?? "").split(/\s+/).filter(Boolean).sort();
const textOf = (html: string): string =>
  html.replace(/<[^>]*>/g, "").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const cutWord = (tag: string): string => { const m = tag.match(/data-cut="([^"]*)"/); return m ? 'data-cut="' + m[1] + '"' : "no data-cut"; };

async function setUp(piece: URL): Promise<{ createElement: any; render: (el: unknown) => string; mod: any } | string> {
  register("data:text/javascript," + encodeURIComponent("export async function load(url, context, next) { if (/\\.(css|svg|png)(\\?|$)/.test(url)) return { format: 'module', source: 'export default {}', shortCircuit: true }; return next(url, context); }"));
  (globalThis as any).window ??= globalThis;
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const i18n = (await import("i18next")).default;
  const { initReactI18next } = await import("react-i18next");
  const en = JSON.parse(await readFile(LOCALE, "utf8"));
  await i18n.use(initReactI18next).init({ lng: "en", fallbackLng: "en", defaultNS: "common", ns: ["common"], resources: { en: { common: en } }, interpolation: { escapeValue: false }, react: { useSuspense: false } });
  let mod: any;
  try { mod = await import(piece.href); } catch (e) { return "broken:" + piece.pathname.replace(/^.*\/src\//, "src/") + " would not load — " + firstLine(e); }
  return { createElement, render: (el) => renderToStaticMarkup(el as never), mod };
}

runCase(async () => {
  const got = await setUp(BARREL);
  if (typeof got === "string") return got.startsWith("cannot:") ? cannotRun(got.slice(7)) : broken(got.slice(7));
  const { createElement, render, mod } = got;
  const piece = mod.CaseSentence;
  if (typeof piece !== "function" && typeof piece !== "object") return broken("src/modules/test-suite/index.ts exports no CaseSentence");
  let html = "";
  try { html = render(createElement(piece, { sentence: SENTENCE })); } catch (e) { return broken("CaseSentence.tsx throws when drawn shut: " + firstLine(e)); }
  const wrong: string[] = [];
  const para = (html.match(/<p\b[^>]*>/) ?? [])[0] ?? "";
  if (para === "") return broken("CaseSentence.tsx draws no paragraph for the sentence");
  const marked = para.includes(MARK);
  if (!marked) wrong.push("CaseSentence.tsx: its shut line-clamp-3 paragraph carries " + cutWord(para) + ', not data-cut="intended"');
  if (classesOf(para).join(" ") !== [...SHUT_CLASSES].sort().join(" ")) wrong.push('CaseSentence.tsx: its shut paragraph draws class "' + classesOf(para).join(" ") + '" where it drew "' + SHUT_CLASSES.join(" ") + '"');
  if (!/data-case-sentence="fits"/.test(html)) wrong.push("CaseSentence.tsx: unmeasured, it no longer says data-case-sentence=\"fits\"");
  if (/<button\b/.test(html)) wrong.push("CaseSentence.tsx: it draws a press while nothing is measured cut");
  if (textOf(html) !== SENTENCE) wrong.push('CaseSentence.tsx: it says "' + textOf(html).slice(0, 80) + '…", not the sentence it was given');
  let src = "";
  try { src = await readFile(DASHBOARD, "utf8"); } catch (e) { return broken("src/modules/kanban/dashboard/DashboardCases.tsx cannot be read — " + firstLine(e)); }
  const lines = src.split("\n").flatMap((l, i) => (/<CaseSentence\b/.test(l) ? [i + 1] : []));
  if (lines.length === 0) wrong.push("DashboardCases.tsx draws no CaseSentence: its case rows lost their sentence");
  if (!/import\s*\{[^}]*\bCaseSentence\b[^}]*\}\s*from\s*['"]@\/modules\/test-suite['"]/.test(src)) wrong.push("DashboardCases.tsx no longer draws the test-suite barrel's CaseSentence");
  if (!marked && lines.length > 0) wrong.push("DashboardCases.tsx: its CaseSentence draws at line" + (lines.length > 1 ? "s " : " ") + lines.join(", ") + " each leave a cut sentence unmarked, so the cutoff check counts it on the Bugs dashboard");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held('CaseSentence\'s shut paragraph carries data-cut="intended" with class "' + SHUT_CLASSES.join(" ") + '", fits and no press; DashboardCases.tsx draws that barrel piece at lines ' + lines.join(", "));
});
