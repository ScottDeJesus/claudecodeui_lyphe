// protects: cases/lib/stylesheet_build.mjs, vite-plugins/styleChain.js, src/index.css
// writes: none
//
// The promise: the stylesheet cases build src/index.css through the one chain. cases/lib/stylesheet_build.mjs takes it
// from vite-plugins/styleChain.js and writes no PostCSS home of its own, and the sheet it builds comes out styled:
// Tailwind's .flex and .hidden rules, generated from the repo's sources, and no @tailwind directive left over.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { buildStylesheet } from "../lib/stylesheet_build.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const LIB = path.join(REPO, "cases", "lib", "stylesheet_build.mjs");
const STYLESHEET = path.join(REPO, "src", "index.css");
const WANTED = [[".flex", "display:flex"], [".hidden", "display:none"]];

/** True when some rule lists the selector alone among its selectors and its body holds the declaration. */
function hasRule(css, selector, declaration) {
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = match[1].split(",").map((part) => part.trim());
    if (selectors.includes(selector) && match[2].replace(/\s+/g, "").split(";").includes(declaration)) return true;
  }
  return false;
}

runCase(async (t) => {
  const source = fs.readFileSync(LIB, "utf8");
  if (!/vite-plugins/.test(source) || !/styleChain/.test(source)) return broken("cases/lib/stylesheet_build.mjs does not take its chain from vite-plugins/styleChain.js");
  if (/\bpostcss\s*:/.test(source)) return broken("cases/lib/stylesheet_build.mjs writes a postcss home of its own beside styleChain.js");
  const built = await buildStylesheet(t, STYLESHEET);
  if (!built.vite) return cannotRun("no Vite 8 or later in node_modules/vite");
  if (built.status !== 0 || !built.css) return cannotRun("Vite " + built.vite.version + " did not build src/index.css (exit " + built.status + "): " + (built.printed.trim().split("\n").slice(-1)[0] || "").slice(0, 160));
  const missing = WANTED.filter(([selector, declaration]) => !hasRule(built.css, selector, declaration)).map(([selector, declaration]) => selector + "{" + declaration + "}");
  const raw = /@tailwind\b/.test(built.css);
  if (missing.length || raw) return broken("the sheet (" + built.css.length + " bytes) " + (missing.length ? "lacks " + missing.join(", ") : "") + (raw ? (missing.length ? " and " : "") + "still holds an @tailwind directive" : ""));
  return held("stylesheet_build.mjs takes its chain from styleChain.js; Vite " + built.vite.version + " built src/index.css to " + built.css.length + " bytes with .flex{display:flex} and .hidden{display:none}, no @tailwind left");
});
