// protects: vite-plugins/styleChain.js, src/index.css, scripts/prod-client-build.sh
// writes: none
//
// The build-chain row docstore search styleChain finds → its text is read → it carries the four before/after pairs of the two reads (vite build into a scratch folder, and prod-client-build.sh as the watcher runs it, each run twice before and after the switch): at least eight Elapsed (wall clock) figures and eight Maximum resident set size figures in KB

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

/** The tokens docstore search finds for some words, or a string saying why it did not answer. At the store's widest
 * limit (50): the default limit of 3 scans so few nearest chunks that a bare word like styleChain stopped reaching the
 * chain's row as the store grew (2026-12-07: limit 3 answered nothing, limit 10 answered INV-12011 at logit 4.558). */
function searched(words) {
  const r = docstore(["search", words, "--limit", "50"]);
  if (r.status !== 0) return "docstore search " + words + " exited " + r.status + ": " + String(r.stderr).trim().slice(0, 120);
  try { return (JSON.parse(r.stdout).rows ?? []).map((row) => row.token).filter(Boolean); } catch { return "docstore search " + words + " printed no JSON"; }
}

/** The build chain's row: the standing row docstore search styleChain finds that is titled the stylesheet chain and governs styleChain.js. */
function chainRow() {
  const tokens = searched("styleChain");
  if (typeof tokens === "string") return tokens;
  for (const token of tokens) {
    const row = standing(token);
    if (typeof row === "string") return row;
    if (row && /vite-plugins\/styleChain\.js/.test(governsOf(row)) && /stylesheet chain/i.test(String(row.title))) return { token, row };
  }
  return null;
}

const WANTED = 8; // two reads, each run twice, before and after
const ELAPSED = /\b\d{1,2}:\d{2}\.\d{2}\b/g;
const RSS = /\b\d{1,3}(?:,\d{3})+\s?KB\b|\b\d{6,}\s?KB\b/g;

runCase(async () => {
  const chain = chainRow();
  if (typeof chain === "string") return cannotRun(chain);
  if (!chain) return broken("docstore search styleChain finds no standing row titled the stylesheet chain that governs vite-plugins/styleChain.js");
  const text = String(chain.row.body ?? "");
  const elapsed = text.match(ELAPSED) ?? [];
  const rss = text.match(RSS) ?? [];
  if (elapsed.length < WANTED || rss.length < WANTED) return broken(chain.token + " holds " + elapsed.length + " wall-clock and " + rss.length + " peak-memory figures; four before/after pairs take " + WANTED + " of each (" + elapsed.join(" ") + ")");
  return held(chain.token + " holds " + elapsed.length + " wall-clock figures (" + elapsed.join(" ") + ") and " + rss.length + " peak-memory figures");
});
