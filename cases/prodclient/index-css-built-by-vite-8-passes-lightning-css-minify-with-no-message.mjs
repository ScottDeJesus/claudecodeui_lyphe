// protects: src/index.css, vite.config.js, src/tailwind/names.css, vite-plugins/styleChain.js, package.json
// writes: none
//
// src/index.css as the repo holds it, with the repo's Tailwind and PostCSS config → built by the repo's Vite 8 or
// later (the root install) with Lightning CSS as the CSS minifier at --logLevel warn → the build exits 0
// and prints no line holding lightningcss, and vite.config.js sets neither css.lightningcss.errorRecovery nor an
// esbuild or disabled cssMinify

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { buildStylesheet } from "../lib/stylesheet_build.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const STYLESHEET = path.join(REPO, "src/index.css");
const CONFIG = path.join(REPO, "vite.config.js");

runCase(async (t) => {
  const config = fs.readFileSync(CONFIG, "utf8");
  if (/errorRecovery/.test(config)) return broken("vite.config.js sets Lightning CSS's errorRecovery: the stylesheet is passed by hiding its refusals");
  const minify = /cssMinify\s*:\s*(['"]esbuild['"]|false)/.exec(config);
  if (minify) return broken("vite.config.js sets cssMinify to " + minify[1] + ": the stylesheet no longer goes through Lightning CSS");
  const built = await buildStylesheet(t, STYLESHEET);
  if (!built.vite) return cannotRun("no Vite 8 or later in node_modules/vite");
  const lines = built.printed.split("\n").filter((line) => /lightningcss/i.test(line));
  if (built.status !== 0) return broken("Vite " + built.vite.version + " exited " + built.status + (built.signal ? " (" + built.signal + ")" : "") + " building src/index.css; " + lines.length + " lightningcss lines, first: " + (lines[0] || built.printed.trim().split("\n").slice(-1)[0] || "none").slice(0, 160));
  if (lines.length) return broken("Vite " + built.vite.version + " built src/index.css but printed " + lines.length + " lines holding lightningcss, first: " + lines[0].slice(0, 160));
  if (!built.css) return broken("Vite " + built.vite.version + " exited 0 but wrote no .css asset for src/index.css");
  return held("Vite " + built.vite.version + " (" + built.vite.dir + ") built src/index.css to " + Math.round(built.css.length / 1024) + " KB through Lightning CSS: exit 0, no lightningcss line, no errorRecovery or esbuild cssMinify in vite.config.js");
});
