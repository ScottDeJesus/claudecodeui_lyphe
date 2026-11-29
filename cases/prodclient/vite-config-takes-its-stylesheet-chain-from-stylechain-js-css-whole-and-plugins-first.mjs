// protects: vite.config.js, vite-plugins/styleChain.js
// writes: none
//
// The promise: vite.config.js, as Vite itself loads it, takes its stylesheet chain from vite-plugins/styleChain.js: its
// css block is styleChain().css whole, styleChain().plugins lead its plugin list, and styleChain.js is one of its config
// dependencies while nothing under src/ or server/ is (INV-11833: a builder's save never restarts the dev client).
// Read through the repo's own Vite's loadConfigFromFile, never by matching the config's text.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));

/** The repo's own Vite's ESM entry: {file, version}, or null when none is installed. */
function viteEntry() {
  const dir = path.join(REPO, "node_modules", "vite");
  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  let entry = pkg.exports?.["."];
  while (entry && typeof entry === "object") entry = entry.import ?? entry.default;
  return entry ? { file: path.join(dir, entry), version: pkg.version } : null;
}

const pluginNames = (list) => [list].flat(Infinity).filter(Boolean).map((plugin) => plugin.name ?? "(unnamed)");

runCase(async () => {
  const chainFile = path.join(REPO, "vite-plugins", "styleChain.js");
  if (!fs.existsSync(chainFile)) return broken("vite-plugins/styleChain.js is not on disk: the stylesheet chain has no home of its own");
  const vite = viteEntry();
  if (!vite) return cannotRun("no Vite in node_modules/vite");
  const { loadConfigFromFile } = await import(pathToFileURL(vite.file).href);
  const env = { command: "build", mode: "production", isSsrBuild: false, isPreview: false };
  const loaded = await loadConfigFromFile(env, path.join(REPO, "vite.config.js"), REPO, "silent");
  if (!loaded) return cannotRun("Vite " + vite.version + " found no vite.config.js in " + REPO);
  const { styleChain } = await import(pathToFileURL(chainFile).href);
  if (typeof styleChain !== "function") return broken("vite-plugins/styleChain.js exports no styleChain function");
  const chain = styleChain();
  const want = JSON.stringify(chain.css);
  const got = JSON.stringify(loaded.config.css);
  if (got !== want) return broken("vite.config.js's css block is " + got + ", styleChain().css is " + want);
  const lead = pluginNames(chain.plugins);
  const all = pluginNames(loaded.config.plugins);
  if (all.slice(0, lead.length).join(",") !== lead.join(",")) {
    return broken("styleChain's plugins [" + lead.join(", ") + "] do not lead vite.config.js's [" + all.slice(0, lead.length + 2).join(", ") + "]");
  }
  const deps = loaded.dependencies.map((dep) => path.relative(REPO, path.resolve(REPO, dep)));
  if (!deps.includes(path.join("vite-plugins", "styleChain.js"))) return broken("vite.config.js does not import vite-plugins/styleChain.js; its config dependencies: " + deps.join(", "));
  const saved = deps.filter((dep) => /^(src|server)[\\/]/.test(dep));
  if (saved.length) return broken("vite.config.js's config dependencies reach files builders save: " + saved.join(", "));
  return held("css " + got + " is styleChain().css; its " + lead.length + " plugin(s) lead the " + all.length + "; " + deps.length + " config dependencies incl. vite-plugins/styleChain.js, none under src/ or server/");
});
