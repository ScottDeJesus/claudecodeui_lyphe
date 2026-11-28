// protects: vite.config.js, scripts/prod-client-build.sh, index.html
// writes: none
//
// the production client :5184 serves from .prod-client/current and the vite.config.js it was built from → the live
// index.html is read and the config's build block searched → index.html carries no modulepreload link and the config
// names no manualChunks, advancedChunks or codeSplitting groups, so a cold load stays the entry script and its
// stylesheet rather than a fan of preloaded vendor chunks

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const CONFIG = path.join(REPO, "vite.config.js");
const PAGE = path.join(REPO, ".prod-client/current/index.html");

runCase(async () => {
  // Comments are stripped first: the config's own comment says why no chunk is grouped, and may name the option.
  const config = fs.readFileSync(CONFIG, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const grouping = /\b(manualChunks|advancedChunks|codeSplitting)\s*:/.exec(config);
  if (grouping) return broken("vite.config.js names " + grouping[1] + ": the entry preloads every grouped chunk on a cold load");
  if (!fs.existsSync(PAGE)) return cannotRun(".prod-client/current/index.html does not exist: no production build is live");
  const page = fs.readFileSync(PAGE, "utf8");
  const preloads = (page.match(/modulepreload/g) || []).length;
  const entries = (page.match(/<script type="module"[^>]*\bsrc=/g) || []).length;
  if (preloads) return broken("the live index.html (" + fs.readlinkSync(path.join(REPO, ".prod-client/current")) + ") carries " + preloads + " modulepreload mentions");
  if (!entries) return broken("the live index.html loads no module entry script");
  return held("the live index.html (" + fs.readlinkSync(path.join(REPO, ".prod-client/current")) + ") carries 0 modulepreload and " + entries + " module entry; vite.config.js names no chunk grouping");
});
