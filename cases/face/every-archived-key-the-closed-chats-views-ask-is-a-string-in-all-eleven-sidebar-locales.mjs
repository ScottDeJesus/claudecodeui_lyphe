// protects: src/modules/sidebar/board/ClosedChatsDialog.tsx, src/modules/sidebar/SidebarContent.tsx, src/modules/i18n/locales/en/sidebar.json, src/modules/i18n/locales/de/sidebar.json, src/modules/i18n/locales/es/sidebar.json, src/modules/i18n/locales/fr/sidebar.json, src/modules/i18n/locales/it/sidebar.json, src/modules/i18n/locales/ja/sidebar.json, src/modules/i18n/locales/ko/sidebar.json, src/modules/i18n/locales/ru/sidebar.json, src/modules/i18n/locales/tr/sidebar.json, src/modules/i18n/locales/zh-CN/sidebar.json, src/modules/i18n/locales/zh-TW/sidebar.json
// writes: none
// With the app set to any of its 11 languages -> the Closed chats dialog and the sidebar's Closed view ask t('archived.<key>') in the
// sidebar namespace (the dialog by useTranslation('sidebar'), SidebarContent by the t its parent hands it) -> every archived.* key
// either file asks is a non-empty string in that locale's sidebar.json archived block, and in each non-English locale the dialog's
// title, emptyTitle and reopen words differ from English. Read from disk; nothing run or written.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const VIEWS = ["src/modules/sidebar/board/ClosedChatsDialog.tsx", "src/modules/sidebar/SidebarContent.tsx"];
const DIALOG = VIEWS[0];
const LOCALES = ["en", "de", "es", "fr", "it", "ja", "ko", "ru", "tr", "zh-CN", "zh-TW"];
const DIALOG_WORDS = ["title", "emptyTitle", "reopen"];
const MIN_KEYS = 12; // the twelve archived.* keys the two views asked when this promise was made

const asked = (file) => {
  const p = path.join(ROOT, file);
  if (!fs.existsSync(p)) return null;
  return [...new Set([...fs.readFileSync(p, "utf8").matchAll(/\bt\(\s*['"]archived\.([A-Za-z0-9_.]+)['"]/g)].map((m) => m[1]))];
};
const book = (loc) => {
  const p = path.join(ROOT, "src/modules/i18n/locales", loc, "sidebar.json");
  if (!fs.existsSync(p)) return { err: "missing" };
  try { return { archived: JSON.parse(fs.readFileSync(p, "utf8")).archived || {} }; } catch (e) { return { err: "unparsable" }; }
};
const get = (o, k) => k.split(".").reduce((a, s) => (a && typeof a === "object" ? a[s] : undefined), o);

runCase(async () => {
  const wrong = [];
  const keysOf = {};
  for (const f of VIEWS) {
    const k = asked(f);
    if (k === null) { wrong.push(path.basename(f) + " is gone"); continue; }
    keysOf[f] = k;
  }
  if (keysOf[DIALOG] && !/useTranslation\(\s*(?:\[\s*)?['"]sidebar['"]/.test(fs.readFileSync(path.join(ROOT, DIALOG), "utf8"))) wrong.push("ClosedChatsDialog.tsx no longer asks the sidebar namespace");
  const all = [...new Set(Object.values(keysOf).flat())];
  if (all.length < MIN_KEYS) wrong.push(`the views ask only ${all.length} archived.* keys, fewer than ${MIN_KEYS}`);
  for (const d of DIALOG_WORDS) if (keysOf[DIALOG] && !keysOf[DIALOG].includes(d)) wrong.push("ClosedChatsDialog.tsx no longer asks archived." + d);
  const books = Object.fromEntries(LOCALES.map((l) => [l, book(l)]));
  const failingFiles = new Set();
  for (const l of LOCALES) {
    const b = books[l];
    if (b.err) { wrong.push(`${l}/sidebar.json ${b.err}`); continue; }
    const miss = all.filter((k) => { const v = get(b.archived, k); return typeof v !== "string" || !v.trim(); });
    if (miss.length) {
      wrong.push(`${l}/sidebar.json lacks ${miss.length}: ${miss.join(",")}`);
      for (const f of VIEWS) if ((keysOf[f] || []).some((k) => miss.includes(k))) failingFiles.add(path.basename(f));
    }
    if (l !== "en" && books.en.archived) {
      const english = DIALOG_WORDS.filter((k) => { const v = get(b.archived, k), e = get(books.en.archived, k); return typeof v === "string" && typeof e === "string" && v.trim() === e.trim(); });
      if (english.length) { wrong.push(`${l}/sidebar.json says English for ${english.join(",")}`); failingFiles.add("ClosedChatsDialog.tsx"); }
    }
  }
  if (wrong.length) return broken((failingFiles.size ? `untranslated in ${[...failingFiles].join(" and ")} — ` : "") + wrong.join("; "));
  return held(`${all.length} archived.* keys asked by ClosedChatsDialog.tsx (${(keysOf[DIALOG] || []).length}) and SidebarContent.tsx (${(keysOf[VIEWS[1]] || []).length}) are strings in all ${LOCALES.length} sidebar.json; the dialog's three words are not English outside en`);
});