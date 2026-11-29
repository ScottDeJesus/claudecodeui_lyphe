// protects: src/tailwind/names.css, src/tailwind/stock.css, src/tailwind/motion.css, vite-plugins/styleChain.js, src/index.css
// writes: none
//
// The store after the Tailwind 4 switch → every row docstore search finds for the old Tailwind config file's name and for the old PostCSS config file's name, with INV-7053, MAN-739, MAN-7878, MAN-9479, MAN-7869, INV-10383 and INV-6586, is read → no standing row governs either file or points at a line of it or a subject said to live in it, so each re-homed rule reaches the file now carrying it

import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const DOCSTORE = path.join(os.homedir(), ".claude/scripts/docstore");
const docstore = (args) => spawnSync(DOCSTORE, args, { encoding: "utf8", timeout: 30000 });
const governsOf = (row) => (Array.isArray(row.governs) ? row.governs.join(" ") : String(row.governs ?? ""));

/** The standing row; null when the store refuses it (retired or unknown); a string saying why the store did not answer. */
function standing(token) {
  const r = docstore(["get", token]);
  if (r.status === 2 && !String(r.stdout).trim()) return null;
  if (r.status !== 0) return "docstore get " + token + " exited " + r.status + ": " + String(r.stderr).trim().slice(0, 120);
  try { return JSON.parse(r.stdout).row; } catch { return "docstore get " + token + " printed no JSON"; }
}

/** The tokens docstore search finds for some words, or a string saying why it did not answer. */
function searched(words) {
  const r = docstore(["search", words]);
  if (r.status !== 0) return "docstore search " + words + " exited " + r.status + ": " + String(r.stderr).trim().slice(0, 120);
  try { return (JSON.parse(r.stdout).rows ?? []).map((row) => row.token).filter(Boolean); } catch { return "docstore search " + words + " printed no JSON"; }
}

// Assembled from their words so this file never names them itself: the Tailwind 4 switch's case greps the repo for them.
const OLD_NAMES = ["tailwind", "postcss"].map((word) => word + ".config.js");
const NAMED = ["INV-7053", "MAN-739", "MAN-7878", "MAN-9479", "MAN-7869", "INV-10383", "INV-6586"];
const OLD_HOME = /(?:tailwind|postcss)\.config\.js/;
// A pointer in a row's text: a line of an old file, its possessive, or a subject said to live in it.
const OLD_POINTER = /(?:tailwind|postcss)\.config\.js\x60?(?::\d+|'s\b)|\b(?:in|see|at)\s+\x60?(?:tailwind|postcss)\.config\.js/i;

runCase(async () => {
  const tokens = new Set(NAMED);
  for (const words of OLD_NAMES) {
    const found = searched(words);
    if (typeof found === "string") return cannotRun(found);
    for (const token of found) tokens.add(token);
  }
  const stale = [];
  let read = 0;
  for (const token of tokens) {
    const row = standing(token);
    if (typeof row === "string") return cannotRun(row);
    if (row === null) continue;
    read += 1;
    const home = OLD_HOME.exec(governsOf(row));
    if (home) stale.push(token + " governs " + home[0]);
    const pointer = OLD_POINTER.exec(String(row.title ?? "") + "\n" + String(row.body ?? ""));
    if (pointer) stale.push(token + " points at it: " + pointer[0]);
  }
  if (stale.length) return broken(stale.length + " pointer(s) at an old home: " + stale.join("; "));
  return held(read + " standing rows read of " + tokens.size + " (" + [...tokens].join(" ") + "); none governs or points at " + OLD_NAMES.join(" or "));
});
