// protects: server/modules/companion/eyes/panel-words.ts, src/modules/i18n/locales/en/common.json
// writes: none
// card-b-153-c-1618: PANEL_WORDS is the eyes' hand-kept copy of the client locale's panel English, edited together with it.
// The gaps plan statuses were withdrawn and their keys left the locale, so the copy must lose them too. This case imports
// PANEL_WORDS, reads the locale, and compares every key under the copied prefixes both ways (a key on one side only, or a
// string that differs), and names any withdrawn gaps / gap-needs-you key the table still holds. Nothing is written.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TABLE = "server/modules/companion/eyes/panel-words.ts";
const LOCALE = "src/modules/i18n/locales/en/common.json";
const PREFIXES = ["roadmap.word.", "roadmap.step.", "roadmap.epicWord.", "dispatcher.status.", "dispatcher.phase."];
const SINGLE_KEYS = ["dispatcher.settling"];
const WITHDRAWN = /(^|\.)gaps$|gap-?needs-?you/i;

function flatten(node: Record<string, unknown>, prefix = "", into: Record<string, string> = {}): Record<string, string> {
  for (const [name, value] of Object.entries(node)) {
    const key = prefix === "" ? name : prefix + "." + name;
    if (typeof value === "string") into[key] = value;
    else if (value !== null && typeof value === "object") flatten(value as Record<string, unknown>, key, into);
  }
  return into;
}

runCase(async () => {
  let words: Record<string, string>;
  let locale: Record<string, string>;
  try {
    words = (await import(pathToFileURL(path.join(REPO, TABLE)).href)).PANEL_WORDS;
    locale = flatten(JSON.parse(readFileSync(path.join(REPO, LOCALE), "utf8")));
  } catch (error) {
    return cannotRun("could not read " + TABLE + " or " + LOCALE + ": " + String((error as Error)?.message ?? error).split("\n")[0]);
  }
  if (!words || typeof words !== "object") return cannotRun(TABLE + " exports no PANEL_WORDS object");
  const inScope = (key: string) => SINGLE_KEYS.includes(key) || PREFIXES.some((prefix) => key.startsWith(prefix));
  const withdrawn = Object.keys(words).filter((key) => WITHDRAWN.test(key));
  const drift: string[] = [];
  for (const key of new Set([...Object.keys(words), ...Object.keys(locale).filter(inScope)])) {
    const mine = words[key];
    const theirs = inScope(key) ? locale[key] : undefined;
    if (mine === theirs || withdrawn.includes(key)) continue;
    if (mine === undefined) drift.push(key + " missing from the table");
    else if (theirs === undefined) drift.push(key + " not in the locale");
    else drift.push(key + " differs from the locale");
  }
  if (withdrawn.length || drift.length) {
    const parts = [];
    if (withdrawn.length) parts.push("still holds withdrawn key(s) " + withdrawn.join(", "));
    if (drift.length) parts.push(drift.length + " other drift: " + drift.slice(0, 4).join("; "));
    return broken(TABLE + ": " + parts.join(" — "));
  }
  return held(TABLE + " holds exactly the locale's " + Object.keys(words).length + " panel keys with the same strings, and no gaps or gap-needs-you key");
});
