// The three scratch Vite wrappers under .verify/lib (vite-scratch, vite-scratch-before, vite-scratch-without-sphere) with CERBERUS_SCRATCH_VITE_CACHE at a scratch folder and SERVER_PORT set -> Vite's resolveConfig loads each as its config file in serve mode -> each loads, resolves '@' to the repo's src/, carries the React plugin, the __APP_VERSION__ define and an /api proxy to SERVER_PORT, keeps the scratch cacheDir; -before also carries serve-pre-change-files, -without-sphere drops the four sphere packages and keeps the rest of the include list.
//
// protects: .verify/lib/vite-scratch.config.mjs, .verify/lib/vite-scratch-before.config.mjs, .verify/lib/vite-scratch-without-sphere.config.mjs, vite.config.js
// writes: none
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = "/home/lyphe/.claude/claudecodeui_lyphe";
const SRC = ROOT + "/src";
const PORT = "59871";
const PREFIX = path.join(os.tmpdir(), "scratch-vite-wrappers-");
const WRAPPERS = [
  ".verify/lib/vite-scratch.config.mjs",
  ".verify/lib/vite-scratch-before.config.mjs",
  ".verify/lib/vite-scratch-without-sphere.config.mjs",
];
const SPHERE = ["@photo-sphere-viewer/core", "@photo-sphere-viewer/cubemap-adapter", "@photo-sphere-viewer/markers-plugin", "three"];

const firstLine = (e) => String((e && e.message) || e).split("\n")[0].slice(0, 200);

/** What the resolved config of one wrapper lacks, as short phrases; [] when it carries the app's config whole. */
function lacks(wrapper, config, cache) {
  const miss = [];
  const alias = ((config.resolve && config.resolve.alias) || []).find((a) => a.find === "@");
  if (!alias || path.resolve(String(alias.replacement)) !== SRC) miss.push("no '@' alias to src/");
  const names = (config.plugins || []).map((p) => String(p && p.name));
  if (!names.some((n) => /react/i.test(n))) miss.push("no React plugin");
  const api = config.server && config.server.proxy && config.server.proxy["/api"];
  const target = api && (typeof api === "string" ? api : api.target);
  if (!target || !String(target).endsWith(":" + PORT)) miss.push("no /api proxy to SERVER_PORT " + PORT + " (saw " + JSON.stringify(target || null) + ")");
  if (!config.define || config.define.__APP_VERSION__ === undefined) miss.push("no __APP_VERSION__ define");
  if (path.resolve(String(config.cacheDir)) !== cache) miss.push("cacheDir " + JSON.stringify(config.cacheDir) + " is not the scratch cache");
  const include = (config.optimizeDeps && config.optimizeDeps.include) || [];
  if (!include.includes("@codemirror/lang-css")) miss.push("optimizeDeps.include lost the app's list");
  if (wrapper.endsWith("without-sphere.config.mjs")) {
    const kept = SPHERE.filter((n) => include.includes(n));
    if (kept.length) miss.push("optimizeDeps.include still holds " + kept.join(", "));
  } else if (!include.includes("three")) miss.push("optimizeDeps.include lacks three");
  if (wrapper.endsWith("before.config.mjs") && !names.includes("serve-pre-change-files")) miss.push("no serve-pre-change-files plugin");
  return miss;
}

runCase(async (t) => {
  let vite;
  try { vite = await import("vite"); } catch (e) { return cannotRun("the repo's Vite would not import — " + firstLine(e)); }
  const cache = fs.mkdtempSync(PREFIX);
  t.defer(() => { if (cache.startsWith(PREFIX)) fs.rmSync(cache, { recursive: true, force: true }); });
  process.env.CERBERUS_SCRATCH_VITE_CACHE = cache;
  process.env.SERVER_PORT = PORT;
  delete process.env.PNH_BEFORE_FILES;
  delete process.env.PNH_BEFORE_DIR;
  const fails = [];
  for (const wrapper of WRAPPERS) {
    let config;
    try {
      config = await vite.resolveConfig({ configFile: path.join(ROOT, wrapper), root: ROOT, mode: "development", logLevel: "silent" }, "serve", "development");
    } catch (e) {
      fails.push(wrapper + ": the config did not load — " + firstLine(e));
      continue;
    }
    const miss = lacks(wrapper, config, cache);
    if (miss.length) fails.push(wrapper + ": " + miss.join("; "));
  }
  if (fails.length) return broken(fails.join(" | "));
  return held("all three scratch wrappers resolve the app's '@' alias, React plugin, define, /api proxy to SERVER_PORT and include list, each with the scratch cacheDir");
});
