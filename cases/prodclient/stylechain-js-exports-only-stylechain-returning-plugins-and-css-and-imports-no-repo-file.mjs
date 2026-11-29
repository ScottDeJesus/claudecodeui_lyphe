// protects: vite-plugins/styleChain.js
// writes: none
//
// The promise: vite-plugins/styleChain.js holds the stylesheet chain and nothing else. One export, styleChain, whose
// answer is exactly { plugins: <array>, css: <object> }; it imports no file of the repo (only packages and node:
// built-ins), so no builder's save reaches vite.config.js through it (INV-11833); and a PostCSS home it names is the
// repo root by absolute path, so a build whose root is a scratch folder (cases/lib/stylesheet_build.mjs) still reads
// the repo's own chain.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));

runCase(async () => {
  const file = path.join(REPO, "vite-plugins", "styleChain.js");
  if (!fs.existsSync(file)) return broken("vite-plugins/styleChain.js is not on disk: the stylesheet chain has no home of its own");
  const source = fs.readFileSync(file, "utf8");
  const specs = [...source.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)(["'])([^"']+)\1/gm)].map((match) => match[2]);
  const local = specs.filter((spec) => spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("file:") || spec.startsWith("@/"));
  if (local.length) return broken("styleChain.js imports files of the repo: " + local.join(", "));
  const mod = await import(pathToFileURL(file).href);
  const names = Object.keys(mod).sort();
  if (names.join(",") !== "styleChain") return broken("styleChain.js exports " + (names.join(", ") || "nothing") + ", not styleChain alone");
  const chain = mod.styleChain();
  const keys = Object.keys(chain ?? {}).sort().join(",");
  if (keys !== "css,plugins") return broken("styleChain() answers keys [" + keys + "], not plugins and css");
  if (!Array.isArray(chain.plugins)) return broken("styleChain().plugins is not an array");
  if (!chain.css || typeof chain.css !== "object" || Array.isArray(chain.css)) return broken("styleChain().css is not an object");
  const home = chain.css.postcss;
  if (typeof home === "string") {
    if (!path.isAbsolute(home)) return broken("styleChain().css.postcss is " + JSON.stringify(home) + ", a relative path: a build rooted elsewhere reads no chain");
    if (fs.realpathSync(home) !== fs.realpathSync(REPO)) return broken("styleChain().css.postcss is " + home + ", not the repo root " + REPO);
  }
  return held("one export, styleChain; it answers plugins[" + chain.plugins.length + "] and css " + JSON.stringify(chain.css) + "; it imports " + (specs.join(", ") || "nothing"));
});
