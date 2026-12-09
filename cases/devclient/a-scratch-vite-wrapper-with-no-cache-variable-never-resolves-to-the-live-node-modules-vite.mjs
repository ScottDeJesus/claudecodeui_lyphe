// protects: .verify/lib/vite-scratch-base.mjs, .verify/lib/vite-scratch.config.mjs, .verify/lib/vite-scratch-before.config.mjs, .verify/lib/vite-scratch-without-sphere.config.mjs
// writes: none
//
// CERBERUS_SCRATCH_VITE_CACHE unset -> Vite's resolveConfig loads each scratch wrapper built on scratchConfig -> each either
// refuses with an error naming its cache, or resolves a cacheDir outside the live node_modules/.vite. None falls back to the
// live server's prebundle cache (the fallback a scratch Vite used to rewrite it, card c-2341). Nothing is optimized: only the
// config is resolved.
import fs from "node:fs";
import path from "node:path";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = "/home/lyphe/.claude/claudecodeui_lyphe";
const LIVE = path.join(ROOT, "node_modules", ".vite");
const WRAPPERS = [
  ".verify/lib/vite-scratch.config.mjs",
  ".verify/lib/vite-scratch-before.config.mjs",
  ".verify/lib/vite-scratch-without-sphere.config.mjs",
];
const firstLine = (e) => String((e && e.message) || e).split("\n")[0].slice(0, 200);
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };

runCase(async () => {
  let vite;
  try { vite = await import("vite"); } catch (e) { return cannotRun("the repo's Vite would not import — " + firstLine(e)); }
  delete process.env.CERBERUS_SCRATCH_VITE_CACHE;
  delete process.env.PNH_BEFORE_FILES;
  delete process.env.PNH_BEFORE_DIR;
  process.env.SERVER_PORT = process.env.SERVER_PORT || "59872";
  const live = real(LIVE);
  const fails = [];
  const saw = [];
  for (const wrapper of WRAPPERS) {
    if (!fs.existsSync(path.join(ROOT, wrapper))) { saw.push(wrapper + ": gone"); continue; }
    let config;
    try {
      config = await vite.resolveConfig({ configFile: path.join(ROOT, wrapper), root: ROOT, mode: "development", logLevel: "silent" }, "serve", "development");
    } catch (e) {
      const why = firstLine(e);
      if (/cache/i.test(why)) { saw.push(wrapper + ": refused (" + why + ")"); continue; }
      fails.push(wrapper + " failed to load for a reason that names no cache: " + why);
      continue;
    }
    const dir = real(String(config.cacheDir));
    if (dir === live || dir.startsWith(live + path.sep)) fails.push(wrapper + " (through .verify/lib/vite-scratch-base.mjs scratchConfig) resolves cacheDir " + config.cacheDir + ", the live node_modules/.vite");
    else saw.push(wrapper + ": cacheDir " + config.cacheDir);
  }
  if (fails.length) return broken("with CERBERUS_SCRATCH_VITE_CACHE unset: " + fails.join(" | "));
  return held("with CERBERUS_SCRATCH_VITE_CACHE unset none falls back to the live cache — " + saw.join("; "));
});
