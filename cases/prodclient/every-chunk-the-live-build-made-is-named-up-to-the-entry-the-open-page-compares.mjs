// protects: src/modules/build-freshness/utils/buildIdentity.ts, scripts/prod-client-build.sh, vite.config.js
// writes: none
//
// the live production build in .prod-client/current → every hashed .js chunk in its assets is reached by name from
// its index.html (through the chunks that import it), or was carried forward from the build it replaced → so a change to
// any chunk, a lazy one included, renames the entry index.html names, which is the identity an open page compares
// (NewBuildNotice) and a forced rebuild of unchanged source leaves alone

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const ROOT = path.join(REPO, ".prod-client");
const ASSET_NAME = /\/?assets\/([\w.-]+\.js)\b|["'`/]([\w.-]+-[\w-]{8}\.js)["'`]/g;

function namesIn(text) {
  const names = new Set();
  for (const match of text.matchAll(ASSET_NAME)) names.add(match[1] ?? match[2]);
  return names;
}

runCase(async () => {
  const current = path.join(ROOT, "current");
  const page = path.join(current, "index.html");
  if (!fs.existsSync(page)) return cannotRun(".prod-client/current/index.html does not exist: no production build is live");
  const assets = path.join(current, "assets");
  const chunks = fs.readdirSync(assets).filter((name) => name.endsWith(".js"));
  const reached = new Set();
  const queue = [...namesIn(fs.readFileSync(page, "utf8"))];
  if (queue.length === 0) return broken("the live index.html names no hashed .js file");
  while (queue.length > 0) {
    const name = queue.pop();
    if (reached.has(name) || !chunks.includes(name)) continue;
    reached.add(name);
    for (const next of namesIn(fs.readFileSync(path.join(assets, name), "utf8"))) queue.push(next);
  }
  const live = fs.realpathSync(current);
  const carried = new Set();
  for (const dir of fs.readdirSync(path.join(ROOT, "builds"), { withFileTypes: true })) {
    const other = path.join(ROOT, "builds", dir.name);
    if (!dir.isDirectory() || other === live || !fs.existsSync(path.join(other, "assets"))) continue;
    for (const name of fs.readdirSync(path.join(other, "assets"))) carried.add(name);
  }
  const orphans = chunks.filter((name) => !reached.has(name) && !carried.has(name));
  if (orphans.length > 0) return broken(orphans.length + " chunk(s) the live build made are named by nothing up to its entry: " + orphans.slice(0, 5).join(", "));
  return held(reached.size + " of " + chunks.length + " chunks are reached by name from index.html; the other " + (chunks.length - reached.size) + " were carried from the build it replaced");
});
