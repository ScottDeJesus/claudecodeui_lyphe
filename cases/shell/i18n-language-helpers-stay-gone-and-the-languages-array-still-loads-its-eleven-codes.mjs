// protects: src/modules/i18n/languages.ts, src/modules/i18n/index.ts, src/modules/i18n/LanguageSelector.tsx, src/modules/i18n/config.ts
// writes: none
//
// Card "languages.ts: getLanguage, getLanguageValues and isLanguageSupported have no caller": the three helpers at the
// foot of src/modules/i18n/languages.ts were each named only by their own declaration; the card removes them and keeps
// the Language type and the languages array that LanguageSelector and config read. This case holds that they stay gone
// and that what they sat beside stays: a signed-in page at 1440x900 and 390x844 imports languages.ts and the i18n
// barrel from the dev client and reads their exports — no getLanguage, getLanguageValues or isLanguageSupported, the
// languages array still the eleven codes in order, each with a label and a nativeName, the barrel still exporting i18n
// and LanguageSelector; and no tracked file outside cases/ names a removed helper. A BROKEN line names each thing wrong.

import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const LANGS = "/src/modules/i18n/languages.ts";
const BARREL = "/src/modules/i18n/index.ts";
const GONE = ["getLanguage", "getLanguageValues", "isLanguageSupported"];
const CODES = ["en", "fr", "es", "ko", "zh-CN", "zh-TW", "ja", "ru", "de", "tr", "it"];
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

function gitGrep(args) {
  try {
    return execFileSync("git", ["grep", "-n", ...args], { cwd: REPO, encoding: "utf8" }).split("\n").filter(Boolean);
  } catch (error) {
    if (error.status === 1) return []; // git grep: no match
    throw error;
  }
}

runCase(async (t) => {
  const wrong = [];
  const said = [];
  for (const gone of GONE) {
    const namers = gitGrep(["-w", gone, "--", ".", ":!cases/"]);
    if (namers.length) wrong.push(`${gone} still named at ${namers.join(", ").slice(0, 120)}`);
  }
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const got = await page.evaluate(async ({ langs, barrel }) => {
      const load = async (p) => {
        try { const m = await import(p); return { names: Object.keys(m), mod: m }; } catch (e) { return { error: String(e && e.message || e).slice(0, 160) }; }
      };
      const l = await load(langs);
      const b = await load(barrel);
      const rows = l.mod && Array.isArray(l.mod.languages)
        ? l.mod.languages.map((x) => ({ value: x.value, full: typeof x.label === "string" && x.label.length > 0 && typeof x.nativeName === "string" && x.nativeName.length > 0 }))
        : null;
      return { langs: { names: l.names, error: l.error, rows }, barrel: { names: b.names, error: b.error } };
    }, { langs: LANGS, barrel: BARREL });
    if (got.langs.error) { wrong.push(`at ${size.name} languages.ts would not load: ${got.langs.error}`); continue; }
    for (const gone of GONE) if (got.langs.names.includes(gone)) wrong.push(`at ${size.name} languages.ts still exports ${gone}`);
    if (!got.langs.rows) wrong.push(`at ${size.name} languages.ts exports no languages array`);
    else {
      const codes = got.langs.rows.map((r) => r.value);
      if (codes.join(",") !== CODES.join(",")) wrong.push(`at ${size.name} languages codes are ${codes.join(",")}`);
      const bare = got.langs.rows.filter((r) => !r.full).map((r) => r.value);
      if (bare.length) wrong.push(`at ${size.name} languages rows lack label or nativeName: ${bare.join(",")}`);
    }
    if (got.barrel.error) wrong.push(`at ${size.name} the i18n barrel would not load: ${got.barrel.error}`);
    else for (const k of ["i18n", "LanguageSelector"]) if (!got.barrel.names.includes(k)) wrong.push(`at ${size.name} the i18n barrel lost ${k}`);
    said.push(`${size.name}: languages.ts exports ${got.langs.names.join(",")} with ${got.langs.rows ? got.langs.rows.length : 0} rows`);
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held(`no removed helper is named or exported, ${said.join("; ")}, and the i18n barrel loads`);
});
