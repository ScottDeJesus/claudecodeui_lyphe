// protects: src/modules/chat/transcript/CompactionMarker.tsx, src/modules/i18n/locales/en/chat.json, src/modules/chat/utils/chatFormatting.ts
// writes: none
//
// compaction-call-lines, phase 5 (seam E): a compaction marker whose call-lines pass ran and saw a call says, after its
// token facts, how many of the calls were put in brief, how many were carried into the new session and at what size, and
// how long the lines took. The five land together: a marker with the five null (every compaction before the pass, or one
// run without it), with no call seen, or with any one of them missing draws exactly what it drew before.
//
// The piece is imported in node, its stylesheets answered empty, window and an empty localStorage stood in, and rendered
// to static markup with React's server renderer over en/chat.json and en/common.json through i18next.

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PIECE = path.join(REPO, "src/modules/chat/transcript/CompactionMarker.tsx");
const FORMAT = path.join(REPO, "src/modules/chat/utils/chatFormatting.ts");
const LOCALES = path.join(REPO, "src/modules/i18n/locales/en");
const BASE = {
  id: "compaction-athena-case", trigger: "manual", summarizerModel: "claude-haiku-4-5", summarizerServed: "claude-haiku-4-5-20251001",
  summarizerEffort: "low", preTokens: 412000, postTokens: 61000, summarizerTokensIn: 398000, summarizerTokensOut: 9100, chunks: 1,
  at: "2026-12-01T07:00:00.000Z",
};
const NONE = { callLinesCalls: null, callLinesWritten: null, callLinesCarried: null, callLinesCarriedTokens: null, callLinesMs: null };
const SET = { callLinesCalls: 40, callLinesWritten: 37, callLinesCarried: 12, callLinesCarriedTokens: 18400, callLinesMs: 31400 };
const AS_BEFORE: Array<[string, Record<string, number | null>]> = [
  ["no call seen (calls 0)", { callLinesCalls: 0, callLinesWritten: 0, callLinesCarried: 0, callLinesCarriedTokens: 0, callLinesMs: 900 }],
  ["its time missing", { ...SET, callLinesMs: null }],
  ["its written count missing", { ...SET, callLinesWritten: null }],
];
const firstLine = (error: unknown): string => String((error as Error)?.message ?? error).split("\n")[0];
const textOf = (html: string): string => html.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

runCase(async () => {
  if (!existsSync(PIECE)) return broken("src/modules/chat/transcript/CompactionMarker.tsx is not on disk");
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
  const chat = JSON.parse(await readFile(path.join(LOCALES, "chat.json"), "utf8"));
  const common = JSON.parse(await readFile(path.join(LOCALES, "common.json"), "utf8"));
  await i18n.use(initReactI18next).init({ lng: "en", fallbackLng: "en", defaultNS: "chat", ns: ["chat", "common"], resources: { en: { chat, common } }, interpolation: { escapeValue: false }, react: { useSuspense: false } });
  let mod: any;
  let format: any;
  try { mod = await import(pathToFileURL(PIECE).href); } catch (error) { return broken("CompactionMarker.tsx would not load: " + firstLine(error)); }
  try { format = (await import(pathToFileURL(FORMAT).href)).formatTokenCount; } catch (error) { return broken("chatFormatting.ts would not load: " + firstLine(error)); }
  const Marker = mod.default ?? mod.CompactionMarker;
  if (typeof Marker !== "function") return broken("CompactionMarker.tsx exports no component");
  if (typeof format !== "function") return broken("chatFormatting.ts exports no formatTokenCount");
  const draw = (five: Record<string, number | null>): string => {
    try { return renderToStaticMarkup(createElement(Marker, { marker: { ...BASE, ...five }, resolveModelLabel: () => null } as never)); }
    catch (error) { return "THREW: " + firstLine(error); }
  };
  const none = draw(NONE);
  if (none.startsWith("THREW")) return broken("a marker whose five call-lines numbers are null makes it throw: " + none);
  const wrong: string[] = [];
  const setText = textOf(draw(SET));
  const fact = "37 of 40 tool calls in brief, 12 carried into this session (" + format(18400) + "), lines written in 31 s";
  const at = setText.indexOf(fact);
  if (at < 0) wrong.push("a marker with calls 40, written 37, carried 12, carriedTokens 18400, ms 31400 does not draw: " + fact + " -- it reads: " + setText.slice(0, 300));
  const wrote = textOf(String(i18n.t("compaction.wrote", { ns: "chat", tokens: format(BASE.summarizerTokensOut) })));
  const wroteAt = setText.indexOf(wrote);
  if (at >= 0 && (wroteAt < 0 || wroteAt > at)) wrong.push("the fact is not drawn after the wrote-tokens fact (" + wrote + ")");
  if (/tool calls in brief/.test(textOf(none))) wrong.push("the marker whose five are null draws a tool-calls fact");
  for (const [label, five] of AS_BEFORE) {
    const html = draw(five);
    if (html !== none) wrong.push("the marker with " + label + " does not draw as the five-null marker does: " + textOf(html).slice(0, 200));
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the marker drew '" + fact + "' after its wrote-tokens fact; with the five null, calls 0, or one of them missing it drew byte for byte the five-null marker");
});
