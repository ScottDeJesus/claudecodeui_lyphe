// protects: src/tailwind/names.css, src/tailwind/stock.css, src/tailwind/motion.css, vite-plugins/styleChain.js, src/index.css
// writes: none
//
// The rows that governed the old Tailwind config file before the switch (INV-7053, MAN-739, MAN-7878, MAN-9479) and MAN-7869 for the Cerberus motions → each is read from the store → each still stands, governs vite-plugins/styleChain.js, src/index.css or a file under src/tailwind/ and neither old config file, and MAN-7869 governs src/tailwind/motion.css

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

const ROWS = ["INV-7053", "MAN-739", "MAN-7878", "MAN-9479", "MAN-7869"];
const NEW_HOME = /src\/tailwind\/(?:names|stock|motion)\.css|vite-plugins\/styleChain\.js|src\/index\.css/;
const OLD_HOME = /(?:tailwind|postcss)\.config\.js/;

runCase(async () => {
  const wrong = [];
  const homes = [];
  for (const token of ROWS) {
    const row = standing(token);
    if (typeof row === "string") return cannotRun(row);
    if (row === null) { wrong.push(token + " no longer stands"); continue; }
    const governs = governsOf(row);
    const old = OLD_HOME.exec(governs);
    const home = NEW_HOME.exec(governs);
    if (old) wrong.push(token + " governs " + old[0]);
    if (!home) wrong.push(token + " governs no file of the chain (" + governs.slice(0, 120) + ")");
    if (token === "MAN-7869" && !/src\/tailwind\/motion\.css/.test(governs)) wrong.push("MAN-7869 does not govern src/tailwind/motion.css");
    if (home) homes.push(token + "→" + home[0]);
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("all " + ROWS.length + " stand on the new homes: " + homes.join(", "));
});
