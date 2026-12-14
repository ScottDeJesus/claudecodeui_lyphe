// protects: src/modules/file-tree/FileTreeHeader.tsx
// protects: src/modules/i18n/locales/en/common.json, src/modules/i18n/locales/de/common.json, src/modules/i18n/locales/es/common.json
// protects: src/modules/i18n/locales/fr/common.json, src/modules/i18n/locales/it/common.json, src/modules/i18n/locales/ja/common.json
// protects: src/modules/i18n/locales/ko/common.json, src/modules/i18n/locales/ru/common.json, src/modules/i18n/locales/tr/common.json
// protects: src/modules/i18n/locales/zh-CN/common.json, src/modules/i18n/locales/zh-TW/common.json
// writes: none
//
// card-b-153-c-2620: the Files tree's New File and New Folder buttons named "(Cmd+N)" / "(Cmd+Shift+N)" in their
// title and aria-label, and no handler exists (Chrome and Edge keep those keys for new and incognito windows and never
// hand them to the page). The promise: fileTree.newFile and fileTree.newFolder in every locale, and the t() fallbacks
// FileTreeHeader.tsx passes for them, are non-empty labels naming no keyboard shortcut. Reads the files only.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase, CannotRun } from "../lib/case.mjs";

const REPO = process.env.CASE_REPO_ROOT_OVERRIDE || fileURLToPath(new URL("../../", import.meta.url));
const HEADER = "src/modules/file-tree/FileTreeHeader.tsx";
const LOCALES = ["en", "de", "es", "fr", "it", "ja", "ko", "ru", "tr", "zh-CN", "zh-TW"];
const KEYS = ["newFile", "newFolder"];
const SHORTCUT = /\b(?:Cmd|Ctrl|Command|Control|Strg|Maj|Shift|Alt|Option|Meta)\s*\+|[⌘⇧⌃⌥]/i;

runCase(async () => {
  const fails = [];
  for (const locale of LOCALES) {
    const rel = `src/modules/i18n/locales/${locale}/common.json`;
    let doc;
    try {
      doc = JSON.parse(fs.readFileSync(path.join(REPO, rel), "utf8"));
    } catch (error) {
      fails.push(`${rel}: does not read as JSON (${String(error?.message ?? error).split("\n")[0]})`);
      continue;
    }
    for (const key of KEYS) {
      const value = doc?.fileTree?.[key];
      if (typeof value !== "string" || !value.trim()) fails.push(`${rel} fileTree.${key} is missing or empty`);
      else if (SHORTCUT.test(value)) fails.push(`${rel} fileTree.${key}="${value}"`);
    }
  }
  let source;
  try {
    source = fs.readFileSync(path.join(REPO, HEADER), "utf8");
  } catch (error) {
    throw new CannotRun(`${HEADER} unreadable: ${String(error?.message ?? error).split("\n")[0]}`);
  }
  for (const key of KEYS) {
    const uses = [...source.matchAll(new RegExp(`t\\(\\s*['"\`]fileTree\\.${key}['"\`]\\s*(?:,\\s*(['"\`])((?:(?!\\1).)*)\\1)?`, "g"))];
    if (uses.length === 0) fails.push(`${HEADER} no longer labels its button with t('fileTree.${key}')`);
    for (const use of uses) {
      const fallback = use[2];
      if (fallback !== undefined && (!fallback.trim() || SHORTCUT.test(fallback))) fails.push(`${HEADER} fallback for fileTree.${key}="${fallback}"`);
    }
  }
  if (fails.length) return broken(`${fails.length} label(s) name a shortcut or are gone: ${fails.join("; ")}`);
  return held(`fileTree.newFile/newFolder in ${LOCALES.length} locales and the ${HEADER} fallbacks name no shortcut`);
});