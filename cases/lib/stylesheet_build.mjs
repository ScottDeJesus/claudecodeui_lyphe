// stylesheet_build.mjs — the repo's real stylesheet through Vite 8's CSS pipeline, nothing else.
//
// buildStylesheet(t, file) builds one stylesheet the way the production client builds src/index.css: the repo's
// postcss.config.js (Tailwind, Autoprefixer) with the repo as the working folder, so Tailwind reads the repo's
// tailwind.config.js and scans the repo's own sources, then Lightning CSS as the CSS minifier. The entry is a
// scratch page in a scratch root that imports the file, the config is a scratch file with no imports, and the
// output lands in the case's scratch folder. The Vite used is the root node_modules/vite, when it is major 8
// or later.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { scratchDir } from "./scratch.mjs";

export const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const BUILD_TIMEOUT_MS = 100000;

/** The repo's own Vite (node_modules/vite) when it is major 8 or later: {bin, version, dir}, or null. */
export function viteAtLeast8() {
  const dir = "node_modules/vite";
  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(path.join(REPO, dir, "package.json"), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  if (pkg.name !== "vite" || Number(String(pkg.version).split(".")[0]) < 8) return null;
  return { bin: path.join(REPO, dir, "bin", "vite.js"), version: pkg.version, dir };
}

/** Build one stylesheet: {vite} null when no Vite 8 is installed, else {vite, status, printed, css}. */
export async function buildStylesheet(t, file) {
  const vite = viteAtLeast8();
  if (!vite) return { vite: null };
  const root = await scratchDir(t, "stylesheet-build");
  const out = path.join(root, "out");
  let rel = path.relative(root, file);
  if (!rel.startsWith(".")) rel = "./" + rel;
  fs.writeFileSync(path.join(root, "index.html"), '<!doctype html><html><head></head><body><script type="module" src="./entry.js"></script></body></html>\n');
  fs.writeFileSync(path.join(root, "entry.js"), "import " + JSON.stringify(rel) + ";\n");
  const config = { root, publicDir: false, css: { postcss: REPO }, build: { outDir: out, emptyOutDir: true, cssMinify: "lightningcss" } };
  fs.writeFileSync(path.join(root, "vite.config.mjs"), "export default " + JSON.stringify(config) + ";\n");
  const run = spawnSync(process.execPath, [vite.bin, "build", "--config", path.join(root, "vite.config.mjs"), "--logLevel", "warn"], {
    cwd: REPO, encoding: "utf8", timeout: BUILD_TIMEOUT_MS, env: { ...process.env, NODE_ENV: "production" },
  });
  const printed = String(run.stdout || "") + String(run.stderr || "");
  let css = "";
  const assets = path.join(out, "assets");
  if (fs.existsSync(assets)) {
    for (const name of fs.readdirSync(assets)) if (name.endsWith(".css")) css += fs.readFileSync(path.join(assets, name), "utf8");
  }
  return { vite, status: run.status, signal: run.signal, printed, css };
}
