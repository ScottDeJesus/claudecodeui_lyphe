// protects: src/modules/test-suite/CaseCureBadge.tsx, src/modules/test-suite/index.ts, src/modules/kanban/dashboard/DashboardCases.tsx, src/modules/i18n/locales/en/common.json
// writes: none
//
// THE CURE BADGE HAS ONE HOME AND SAYS WHAT IT SAID (test-suite-screen phase 3). CaseCureBadge({ walkWord }) left
// DashboardCases' CURE_WORDS and cureBadge for src/modules/test-suite: where a regression's cure walk stands, as a
// compact badge — no walk is "none" (neutral), each word the house reads has its own sentence and tone, dead is said
// as stopped, and a word this build does not know is "ended" (warn), never a blank. The Bugs dashboard and the Test
// Suite screen's Broken view both draw it.
//
// The barrel is imported in node and each walk word rendered over en/common.json; the class set is compared with the
// kit's Badge given the tone and vv-badge--compact, the text with the English of the key. Nothing leaves the process.

import { readFile } from "node:fs/promises";
import { register } from "node:module";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const LOCALE = new URL("../../src/modules/i18n/locales/en/common.json", import.meta.url);
const BARREL = new URL("../../src/modules/test-suite/index.ts", import.meta.url);
const KIT = new URL("../../src/shared/ui/index.ts", import.meta.url);
const CURE = "kanban.dashboard.cases.cure.";

const WALKS: Array<[string | null, string, string]> = [
  [null, "none", "neutral"],
  ["walking", "walking", "info"],
  ["done", "done", "positive"],
  ["ruling", "ruling", "warn"],
  ["nothing-changed", "nothingChanged", "warn"],
  ["blocked", "blocked", "warn"],
  ["stopped", "stopped", "warn"],
  ["dead", "stopped", "warn"],
  ["gone", "gone", "neutral"],
  ["a-word-no-build-knows", "ended", "warn"],
];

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
  const piece = barrel.CaseCureBadge;
  if (typeof piece !== "function" && typeof piece !== "object") return broken("the test-suite barrel exports no CaseCureBadge");
  const wrong: string[] = [];
  const said: string[] = [];
  for (const [walkWord, key, tone] of WALKS) {
    const english = t(CURE + key);
    if (english === "" || english === CURE + key) { wrong.push(CURE + key + " has no English in en/common.json"); continue; }
    let html = "";
    try { html = render(createElement(piece, { walkWord })); } catch (e) { wrong.push(JSON.stringify(walkWord) + " throws: " + firstLine(e)); continue; }
    const want = render(createElement(kit.Badge, { tone, className: "vv-badge--compact" }, english));
    if (textOf(html) !== english) wrong.push(JSON.stringify(walkWord) + ' says "' + textOf(html) + '", not "' + english + '"');
    if (!same(classesOf(html), classesOf(want))) wrong.push(JSON.stringify(walkWord) + ' draws class "' + [...classesOf(html)].join(" ") + '" where the kit\'s compact ' + tone + ' Badge draws "' + [...classesOf(want)].join(" ") + '"');
    said.push(String(walkWord) + "=" + english + "/" + tone);
  }
  if (wrong.length > 0) return broken(wrong.slice(0, 6).join("; ") + (wrong.length > 6 ? " (+" + (wrong.length - 6) + ")" : ""));
  return held("the barrel's CaseCureBadge draws the compact kit Badge for every walk word: " + said.join(", "));
});
