// protects: vite.config.js, vite-plugins/, scripts/, deploy/
// writes: none
//
// The client chain's files vite.config.js, vite-plugins/, scripts/ and deploy/ as the repo holds them → every line is
// searched for Vite 7, rollup or esbuild in any letter case → no line names them, save an esbuild line under
// deploy/dev-supervisor/ or one that names tsx: the API server's tsx, outside the client chain

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const SEARCHED = ["vite.config.js", "vite-plugins", "scripts", "deploy"];
const OLD_CHAIN = /vite 7(?!\d)|rollup|esbuild/i;
// tsx (the API server's runner, and the dev supervisor that restarts it) uses esbuild; that is not the client chain.
const apiServers = (relative, line) => !/vite 7(?!\d)|rollup/i.test(line) && (relative.startsWith("deploy/dev-supervisor/") || /\btsx\b/.test(line));

const filesUnder = (start) => {
  if (!fs.existsSync(start)) return [];
  if (!fs.statSync(start).isDirectory()) return [start];
  const out = [];
  for (const entry of fs.readdirSync(start, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const full = path.join(start, entry.name);
    if (entry.isDirectory()) out.push(...filesUnder(full));
    else if (entry.isFile() && fs.statSync(full).size < 4000000) out.push(full);
  }
  return out;
};

runCase(async () => {
  const found = [];
  let read = 0;
  for (const top of SEARCHED) {
    for (const file of filesUnder(path.join(REPO, top))) {
      const text = fs.readFileSync(file, "utf8");
      if (text.includes("\0")) continue;
      read += 1;
      const relative = path.relative(REPO, file);
      text.split("\n").forEach((line, i) => {
        if (OLD_CHAIN.test(line) && !apiServers(relative, line)) found.push(relative + ":" + (i + 1) + " " + JSON.stringify(line.trim().slice(0, 70)));
      });
    }
  }
  if (!read) return cannotRun("none of " + SEARCHED.join(", ") + " could be read");
  if (found.length) return broken(found.length + " line(s) still describe the old client chain: " + found.slice(0, 3).join("; "));
  return held(read + " files read; no line names Vite 7, rollup or esbuild outside the API server's tsx");
});
