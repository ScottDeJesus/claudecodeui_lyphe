// protects: node_modules/.vite/deps/_metadata.json, vite.config.js, src/modules/plugins/PluginSettingsTab.tsx
// writes: none
//
// The live dev client on :5183 and its prebundle cache node_modules/.vite/deps/_metadata.json -> the metadata read against
// vite.config.js's optimizeDeps.include, and every module PluginSettingsTab.tsx reaches walked over HTTP -> the metadata lists
// every include entry, each entry's src lies inside the repo's own node_modules, and every /node_modules/.vite/deps/ file the
// walk reaches answers 200 (no 504 Outdated Optimize Dep). A scratch Vite that rewrote the shared cache breaks all three.
import fs from "node:fs";
import path from "node:path";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = "/home/lyphe/.claude/claudecodeui_lyphe";
const DEPS = ROOT + "/node_modules/.vite/deps";
const META = DEPS + "/_metadata.json";
const ORIGIN = "http://127.0.0.1:5183";
const START = "/src/modules/plugins/PluginSettingsTab.tsx";
const LIMIT = 1500;
const WAVE = 12;
const IMPORTS = /(?:\bfrom\s*|\bimport\s*\(?\s*)["']((?:\/|\.\.?\/)[^"'\s,()\[\]{}]+)["']/g;
const firstLine = (e) => String((e && e.message) || e).split("\n")[0].slice(0, 200);

async function get(url) {
  try {
    const res = await fetch(ORIGIN + url, { signal: AbortSignal.timeout(30000) });
    return { status: res.status, text: res.status === 200 ? await res.text() : "" };
  } catch (e) { return { status: 0, text: "", error: firstLine(e) }; }
}

function follows(from, text) {
  const out = [];
  for (const m of text.matchAll(IMPORTS)) {
    let u;
    try { u = new URL(m[1], ORIGIN + from); } catch { continue; }
    if (u.origin !== ORIGIN) continue;
    if (u.pathname.startsWith("/src/") || (u.pathname.startsWith("/node_modules/.vite/deps/") && u.pathname.endsWith(".js"))) out.push(u.pathname + u.search);
  }
  return out;
}

runCase(async () => {
  const fails = [];
  let meta;
  try { meta = JSON.parse(fs.readFileSync(META, "utf8")); } catch (e) { return broken(META + " could not be read: " + firstLine(e)); }
  const optimized = meta.optimized || {};
  let vite;
  try { vite = await import("vite"); } catch (e) { return cannotRun("the repo's Vite would not import — " + firstLine(e)); }
  let config;
  try {
    config = await vite.resolveConfig({ configFile: ROOT + "/vite.config.js", root: ROOT, mode: "development", logLevel: "silent" }, "serve", "development");
  } catch (e) { return cannotRun("vite.config.js would not resolve — " + firstLine(e)); }
  const include = ((config.optimizeDeps && config.optimizeDeps.include) || []).filter((n) => !n.includes(">"));
  const missing = include.filter((n) => !(n in optimized));
  if (missing.length) fails.push("node_modules/.vite/deps/_metadata.json lists " + Object.keys(optimized).length + " optimized deps and lacks " + missing.length + " of vite.config.js's " + include.length + " include entries (" + missing.slice(0, 5).join(", ") + ")");
  const outside = Object.entries(optimized).filter(([, v]) => !path.resolve(DEPS, String(v.src)).startsWith(ROOT + "/node_modules/")).map(([k]) => k);
  if (outside.length) fails.push("node_modules/.vite/deps/_metadata.json entries whose src lies outside the repo's node_modules (written by a Vite rooted elsewhere): " + outside.slice(0, 4).join(", "));

  const first = await get(START);
  if (first.status === 0) return cannotRun("the dev client on :5183 did not answer: " + first.error);
  if (first.status !== 200) fails.push(":5183 answered " + first.status + " for " + START);
  const seen = new Set([START]);
  let queue = follows(START, first.text).filter((u) => !seen.has(u) && seen.add(u));
  const bad = [];
  let deps = 0;
  while (queue.length && seen.size < LIMIT) {
    const wave = queue.splice(0, WAVE);
    const answers = await Promise.all(wave.map(get));
    wave.forEach((u, i) => {
      const a = answers[i];
      if (u.startsWith("/node_modules/.vite/deps/")) deps++;
      if (a.status !== 200) bad.push(u.replace(/\?.*$/, "") + " " + (a.status || a.error));
      for (const n of follows(u, a.text)) if (!seen.has(n)) { seen.add(n); queue.push(n); }
    });
  }
  if (deps === 0) fails.push("the walk from " + START + " reached no prebundled dep (" + seen.size + " modules)");
  if (bad.length) fails.push(":5183 answered non-200 for " + bad.length + " of " + seen.size + " modules reached from PluginSettingsTab.tsx (" + deps + " prebundled): " + bad.slice(0, 5).join(", "));
  if (fails.length) return broken(fails.join(" | "));
  return held("_metadata.json lists all " + include.length + " include entries inside the repo's node_modules; " + seen.size + " modules reached from PluginSettingsTab.tsx, " + deps + " prebundled, all 200");
});
