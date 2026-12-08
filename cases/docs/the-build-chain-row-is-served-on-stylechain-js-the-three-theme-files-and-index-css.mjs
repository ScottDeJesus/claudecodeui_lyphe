// protects: vite-plugins/styleChain.js, src/tailwind/names.css, src/tailwind/stock.css, src/tailwind/motion.css, src/index.css
// writes: none
//
// The build-chain row docstore search styleChain finds (MAN-10334 at writing) → docstore govern is asked for vite-plugins/styleChain.js, src/tailwind/names.css, src/tailwind/stock.css, src/tailwind/motion.css and src/index.css → the row is among the rows served on each of the five, so an editor of any file of the chain is handed the chain's statement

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

const FILES = ["vite-plugins/styleChain.js", "src/tailwind/names.css", "src/tailwind/stock.css", "src/tailwind/motion.css", "src/index.css"];

runCase(async () => {
  const chain = chainRow();
  if (typeof chain === "string") return cannotRun(chain);
  if (!chain) return broken("docstore search styleChain finds no standing row titled the stylesheet chain that governs vite-plugins/styleChain.js");
  const unserved = [];
  for (const file of FILES) {
    const g = docstore(["govern", path.join(REPO, file), "--text"]);
    if (g.status !== 0) return cannotRun("docstore govern " + file + " exited " + g.status + ": " + String(g.stderr).trim().slice(0, 120));
    const served = g.stdout.split("\n").map((line) => (/^((?:MAN|INV)-\d+)\b/.exec(line) || [])[1]).filter(Boolean);
    if (!served.includes(chain.token)) unserved.push(file + " (served: " + (served.slice(0, 5).join(" ") || "nothing") + ")");
  }
  if (unserved.length) return broken(chain.token + " is not served on " + unserved.length + " of " + FILES.length + ": " + unserved.join("; "));
  return held(chain.token + " is served on all " + FILES.length + ": " + FILES.join(", "));
});
