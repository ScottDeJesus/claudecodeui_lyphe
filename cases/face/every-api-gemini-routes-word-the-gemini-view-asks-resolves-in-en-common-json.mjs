// protects: src/modules/gemini-spend, src/modules/i18n/locales/en/common.json
// writes: none
// The Gemini view as it stands -> every file of src/modules/gemini-spend/ is read for the api.gemini.routes keys it names -> each resolves to words in src/modules/i18n/locales/en/common.json (a string, or its _one/_other forms), title and empty among them, so no Google Routes word is missing or written into the code.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MOD = path.join(ROOT, "src/modules/gemini-spend");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const source = (file) => { const p = path.join(MOD, file); return fs.existsSync(p) ? strip(fs.readFileSync(p, "utf8")) : null; };
const WORDS_FILE = path.join(ROOT, "src/modules/i18n/locales/en/common.json");
const lookup = (words, key) => key.split(".").reduce((node, part) => (node && typeof node === "object" ? node[part] : undefined), words);

runCase(async () => {
  if (!fs.existsSync(MOD)) return broken("src/modules/gemini-spend is not on disk");
  const words = JSON.parse(fs.readFileSync(WORDS_FILE, "utf8"));
  const keys = new Set(), prefixes = new Set();
  for (const f of fs.readdirSync(MOD).filter((f) => /\.(ts|tsx)$/.test(f))) {
    for (const m of source(f).matchAll(/['"`](api\.gemini\.routes(?:\.[A-Za-z0-9_]+)*\.?)['"`]/g)) (m[1].endsWith(".") ? prefixes : keys).add(m[1].replace(/\.$/, ""));
  }
  if (keys.size === 0) return broken("no file of src/modules/gemini-spend names an api.gemini.routes word");
  for (const need of ["api.gemini.routes.title", "api.gemini.routes.empty"]) if (!keys.has(need)) return broken(`the view never asks ${need}`);
  const bad = [...keys].filter((k) => { const v = lookup(words, k); if (typeof v === "string" && v.trim()) return false; return !(typeof lookup(words, k + "_one") === "string" && typeof lookup(words, k + "_other") === "string"); });
  const badPrefix = [...prefixes].filter((p) => { const v = lookup(words, p); return !v || typeof v !== "object"; });
  if (bad.length || badPrefix.length) return broken("unresolved in en/common.json: " + [...bad, ...badPrefix.map((p) => p + ".*")].join(", "));
  return held(`${keys.size} api.gemini.routes words (and ${prefixes.size} prefixes) all resolve in en/common.json`);
});
