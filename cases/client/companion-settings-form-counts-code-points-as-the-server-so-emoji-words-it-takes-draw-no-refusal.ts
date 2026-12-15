// protects: src/modules/companion/CompanionSettingsForm.tsx, server/modules/companion/companion-settings.ts
// writes: none
//
// THE FORM COUNTS AS THE SERVER COUNTS. CompanionSettingsForm copies saveCompanionSettings' limits (name and
// operatorName 1-40, register 200-16000, deliveryNote 0-120), and the server's checkText counts characters as code
// points (characterCount: one emoji is one). So a field the server would take draws no amber refusal, and a field it
// would refuse draws one that gives the server's count, never the UTF-16 count that counts an emoji twice.
//
// The form is imported in node, its stylesheets answered empty, window and an empty localStorage stood in, and rendered
// to static markup with React's server renderer over every en locale namespace through i18next. A field's refusal is the
// span whose id ends `-<field>-help` with role="alert"; a change to how that span is found is a change to how this case
// finds things, never to what it checks. Code points are counted here with [...s].length, the server's rule.

import { existsSync, readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PLACE = "src/modules/companion/CompanionSettingsForm.tsx";
const PIECE = path.join(REPO, PLACE);
const LOCALES = path.join(REPO, "src/modules/i18n/locales/en");
const E = "\u{1F600}"; // one astral-plane character: two UTF-16 units, one code point
const firstLine = (error: unknown): string => String((error as Error)?.message ?? error).split("\n")[0];
const textOf = (html: string): string =>
  html.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const FIELDS = ["name", "operatorName", "register", "deliveryNote"] as const;

/** The refusal a field draws, as text; null when it draws its helper. */
function refusal(html: string, field: string): string | null {
  const at = html.search(new RegExp(`<span id="[^"]*-${field}-help"[^>]*role="alert"`));
  if (at < 0) return null;
  // The refusal span holds spans of its own (the ▲): read to the </span> that closes it, not the first one.
  const tag = /<span\b[^>]*>|<\/span>/g;
  tag.lastIndex = at;
  let depth = 0;
  for (let m = tag.exec(html); m !== null; m = tag.exec(html)) {
    depth += m[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return textOf(html.slice(at, m.index));
  }
  return textOf(html.slice(at, at + 400));
}

runCase(async () => {
  if (!existsSync(PIECE)) return broken(PLACE + " is not on disk");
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
  const resources: Record<string, unknown> = {};
  for (const file of readdirSync(LOCALES).filter((f) => f.endsWith(".json"))) {
    resources[file.replace(/\.json$/, "")] = JSON.parse(await readFile(path.join(LOCALES, file), "utf8"));
  }
  if (!resources.settings) return broken("src/modules/i18n/locales/en/settings.json is not on disk");
  await i18n.use(initReactI18next).init({ lng: "en", fallbackLng: "en", defaultNS: "common", ns: Object.keys(resources), resources: { en: resources as any }, interpolation: { escapeValue: false }, react: { useSuspense: false } });
  let mod: any;
  try {
    mod = await import(pathToFileURL(PIECE).href);
  } catch (error) {
    return broken("CompanionSettingsForm.tsx would not load: " + firstLine(error));
  }
  const Form = mod.CompanionSettingsForm ?? mod.default;
  if (Form == null) return broken(PLACE + " exports no CompanionSettingsForm");
  const draw = (settings: Record<string, string>): string =>
    renderToStaticMarkup(createElement(Form, { settings, onSave: async () => {} } as never));

  const wrong: string[] = [];
  // Words the server takes: 21, 40 and 100 code points (42, 80 and 200 UTF-16 units).
  const taken = { name: E.repeat(21), operatorName: E.repeat(40), register: "a".repeat(200), deliveryNote: E.repeat(100) };
  let html: string;
  try {
    html = draw(taken);
  } catch (error) {
    return broken(PLACE + " throws when drawn: " + firstLine(error));
  }
  if (!/role="alert"|-help"/.test(html)) return broken(PLACE + " drew no field helper at all; the case cannot find its fields");
  for (const field of FIELDS) {
    const said = refusal(html, field);
    if (said !== null) wrong.push(`${PLACE}: ${field} of ${[...taken[field]].length} code points, which the server takes, draws the refusal "${said.slice(0, 80)}"`);
  }
  // Words the server refuses: a name of 41 and a register of 150 code points (82 and 300 UTF-16 units).
  const refused = { name: E.repeat(41), operatorName: "Scott", register: E.repeat(150), deliveryNote: "" };
  try {
    html = draw(refused);
  } catch (error) {
    return broken(PLACE + " throws when drawn: " + firstLine(error));
  }
  for (const [field, points, units] of [["name", 41, 82], ["register", 150, 300]] as const) {
    const said = refusal(html, field);
    if (said === null) wrong.push(`${PLACE}: ${field} of ${points} code points (${units} UTF-16 units), which the server refuses, draws no refusal`);
    else if (!new RegExp(`\\b${points}\\b`).test(said) || new RegExp(`\\b${units}\\b`).test(said)) wrong.push(`${PLACE}: ${field}'s refusal says "${said.slice(0, 80)}", not the server's count ${points}`);
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("21/40/100-emoji name, his name and note draw no refusal; a 41-emoji name and 150-emoji register are refused with 41 and 150");
});