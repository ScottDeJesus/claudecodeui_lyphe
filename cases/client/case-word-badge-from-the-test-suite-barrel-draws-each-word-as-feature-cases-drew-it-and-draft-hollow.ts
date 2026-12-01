// protects: src/modules/test-suite/CaseWordBadge.tsx, src/modules/test-suite/index.ts, src/modules/roadmap/modals/FeatureCases.tsx, src/modules/i18n/locales/en/common.json
// writes: none
//
// THE WORD BADGE HAS ONE HOME AND DRAWS WHAT IT DREW (test-suite-screen phase 3). CaseWordBadge({ word }) and
// caseWordTone(word) left FeatureCases' WORD_KEYS and WORD_TONES for src/modules/test-suite, with its rules: what broke
// (broken, regressed, can't run) is a FILLED warn badge, the quiet words (holding, not run) are HOLLOW neutral ones,
// not run's ring is dashed; draft joined them, neutral and hollow, saying testSuite.word.draft. The roadmap's feature
// cases and the Test Suite screen both draw a case's word through it, so a later change to it changes both.
//
// The barrel is imported in node and each word rendered with React's server renderer over en/common.json; the badge's
// class set is compared with the kit's own Badge given the tone, variant and class FeatureCases gave it, and its text
// with the English of the key. Nothing is drawn on a screen and nothing leaves the process.

import { readFile } from "node:fs/promises";
import { register } from "node:module";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const LOCALE = new URL("../../src/modules/i18n/locales/en/common.json", import.meta.url);
const BARREL = new URL("../../src/modules/test-suite/index.ts", import.meta.url);
const KIT = new URL("../../src/shared/ui/index.ts", import.meta.url);

const WORDS = [
  ["holding", "roadmap.cases.word.holding", "neutral", "outline", undefined],
  ["broken", "roadmap.cases.word.broken", "warn", undefined, undefined],
  ["regressed", "roadmap.cases.word.regressed", "warn", undefined, undefined],
  ["not run", "roadmap.cases.word.notRun", "neutral", "outline", "border-dashed"],
  ["can't run", "roadmap.cases.word.cantRun", "warn", undefined, undefined],
  ["draft", "testSuite.word.draft", "neutral", "outline", undefined],
] as const;

const firstLine = (e: unknown): string => String((e as { message?: unknown })?.message ?? e).split("\n")[0];
const classesOf = (html: string): Set<string> => new Set(((html.match(/class="([^"]*)"/) ?? [])[1] ?? "").split(/\s+/).filter(Boolean));
const textOf = (html: string): string =>
  html.replace(/<[^>]*>/g, "").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const same = (a: Set<string>, b: Set<string>): boolean => a.size === b.size && [...a].every((x) => b.has(x));

async function setUp(): Promise<{ createElement: any; render: (el: unknown) => string; t: (k: string) => string; kit: any; barrel: any } | string> {
  register("data:text/javascript," + encodeURIComponent("export async function load(url, context, next) { if (/\\.(css|svg|png)(\\?|$)/.test(url)) return { format: 'module', source: 'export default {}', shortCircuit: true }; return next(url, context); }"));
  (globalThis as any).window ??= globalThis;
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const i18n = (await import("i18next")).default;
  const { initReactI18next } = await import("react-i18next");
  const en = JSON.parse(await readFile(LOCALE, "utf8"));
  await i18n.use(initReactI18next).init({ lng: "en", fallbackLng: "en", defaultNS: "common", ns: ["common"], resources: { en: { common: en } }, interpolation: { escapeValue: false }, react: { useSuspense: false } });
  let kit: any;
  try { kit = await import(KIT.href); } catch (e) { return "cannot:the kit's barrel would not load — " + firstLine(e); }
  let barrel: any;
  try { barrel = await import(BARREL.href); } catch (e) { return "broken:src/modules/test-suite/index.ts would not load — " + firstLine(e); }
  return { createElement, render: (el) => renderToStaticMarkup(el as never), t: (k) => String(i18n.t(k)), kit, barrel };
}

runCase(async () => {
  const got = await setUp();
  if (typeof got === "string") return got.startsWith("cannot:") ? cannotRun(got.slice(7)) : broken(got.slice(7));
  const { createElement, render, t, kit, barrel } = got;
  if (typeof kit.Badge !== "function" && typeof kit.Badge !== "object") return cannotRun("the kit's barrel exports no Badge");
  const piece = barrel.CaseWordBadge;
  if (typeof piece !== "function" && typeof piece !== "object") return broken("the test-suite barrel exports no CaseWordBadge");
  if (typeof barrel.caseWordTone !== "function") return broken("the test-suite barrel exports no caseWordTone function");
  const wrong: string[] = [];
  const said: string[] = [];
  for (const [word, key, tone, variant, extra] of WORDS) {
    const english = t(key);
    if (english === "" || english === key) { wrong.push(key + " has no English in en/common.json"); continue; }
    const answered = barrel.caseWordTone(word);
    if (answered !== tone) wrong.push('caseWordTone("' + word + '") answers ' + JSON.stringify(answered) + ", not " + tone);
    let html = "";
    try { html = render(createElement(piece, { word })); } catch (e) { wrong.push('"' + word + '" throws: ' + firstLine(e)); continue; }
    const want = render(createElement(kit.Badge, { tone, variant, className: extra }, english));
    if (textOf(html) !== english) wrong.push('"' + word + '" says "' + textOf(html) + '", not "' + english + '"');
    if (!same(classesOf(html), classesOf(want))) {
      wrong.push('"' + word + '" draws class "' + [...classesOf(html)].join(" ") + '" where the kit\'s Badge (' + tone + (variant ? ", " + variant : ", filled") + (extra ? ", " + extra : "") + ') draws "' + [...classesOf(want)].join(" ") + '"');
    }
    said.push(word + "=" + english + "/" + tone + (variant ? "/" + variant : "/filled") + (extra ? "/dashed" : ""));
  }
  if (wrong.length > 0) return broken(wrong.slice(0, 6).join("; ") + (wrong.length > 6 ? " (+" + (wrong.length - 6) + ")" : ""));
  return held("the barrel's CaseWordBadge draws the kit's Badge for all six words: " + said.join(", "));
});
