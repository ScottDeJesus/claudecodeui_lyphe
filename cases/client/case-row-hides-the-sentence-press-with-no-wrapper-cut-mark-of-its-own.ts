// protects: src/modules/test-suite/CaseRow.tsx, src/modules/test-suite/CaseSentence.tsx
// writes: none
//
// CASEROW HIDES THE SENTENCE'S PRESS AND LEAVES THE MARK TO CASESENTENCE (card: the Bugs dashboard wrongly reports ten
// shortened case sentences as problems). CaseRow used to wrap each CaseSentence in a div carrying data-cut="intended",
// a caller's patch for a mark CaseSentence did not set. CaseSentence now marks its own clamped paragraph, so the
// wrapper's mark is redundant and would hide any other cut inside it from web-walk's cutoff check; the wrapper keeps
// only its press hiding ([&_button[aria-expanded]]:hidden), the Test Suite row's sentence being one press from its sheet.
//
// CaseRow.tsx is read for the element opened right before each CaseSentence draw; CaseSentence.tsx is imported in node
// and rendered shut over en/common.json, its line-clamp-3 paragraph carrying the mark. Nothing leaves the process.

import { readFile } from "node:fs/promises";
import { register } from "node:module";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const PIECE = new URL("../../src/modules/test-suite/CaseSentence.tsx", import.meta.url);
const ROW = new URL("../../src/modules/test-suite/CaseRow.tsx", import.meta.url);
const HIDES = "[&_button[aria-expanded]]:hidden";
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
  let src = "";
  try { src = await readFile(ROW, "utf8"); } catch (e) { return broken("src/modules/test-suite/CaseRow.tsx cannot be read — " + firstLine(e)); }
  const wrong: string[] = [];
  const draws = [...src.matchAll(/<CaseSentence\b/g)];
  if (draws.length === 0) wrong.push("CaseRow.tsx draws no CaseSentence");
  const lines: number[] = [];
  for (const d of draws) {
    const before = src.slice(0, d.index);
    const line = before.split("\n").length;
    lines.push(line);
    const open = before.match(/<([A-Za-z][\w.]*)\b([^<>]*)>\s*$/);
    if (open === null) { wrong.push("CaseRow.tsx line " + line + ": the CaseSentence has no wrapper hiding its press"); continue; }
    const attrs = open[2];
    const cut = attrs.match(/data-cut=(?:"[^"]*"|\{[^}]*\})/);
    if (cut !== null) wrong.push("CaseRow.tsx line " + line + ": the wrapper around CaseSentence still carries " + cut[0] + " of its own, the mark CaseSentence sets on its clamped paragraph");
    if (!attrs.includes(HIDES)) wrong.push("CaseRow.tsx line " + line + ": the wrapper around CaseSentence no longer hides its press (" + HIDES + ")");
  }
  const got = await setUp(PIECE);
  if (typeof got === "string") return got.startsWith("cannot:") ? cannotRun(got.slice(7)) : broken(got.slice(7));
  const { createElement, render, mod } = got;
  if (typeof mod.CaseSentence !== "function" && typeof mod.CaseSentence !== "object") return broken("src/modules/test-suite/CaseSentence.tsx exports no CaseSentence");
  let html = "";
  try { html = render(createElement(mod.CaseSentence, { sentence: SENTENCE })); } catch (e) { return broken("CaseSentence.tsx throws when drawn shut: " + firstLine(e)); }
  const para = (html.match(/<p\b[^>]*>/) ?? [])[0] ?? "";
  if (!para.includes("line-clamp-3") || !para.includes(MARK)) wrong.push("CaseSentence.tsx: the shut paragraph CaseRow's wrappers hold carries " + cutWord(para) + (para.includes("line-clamp-3") ? "" : " and no line-clamp-3") + ', not data-cut="intended" on its clamp');
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("CaseRow.tsx's " + draws.length + " CaseSentence wrappers (lines " + lines.join(", ") + ") hide the press with no data-cut of their own; CaseSentence marks its own clamp");
});
