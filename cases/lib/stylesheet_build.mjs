// stylesheet_build.mjs — the repo's real stylesheet through Vite 8's CSS pipeline, nothing else.
//
// buildStylesheet(t, file) builds one stylesheet the way the production client builds src/index.css: the chain comes
// from vite-plugins/styleChain.js, the same file vite.config.js reads (its plugins and its `css` block), with the repo
// as the working folder so the chain reads the repo's own config and scans the repo's own sources, then Lightning CSS
// as the CSS minifier. The entry is a scratch page in a scratch root that imports the file, the config is a scratch
// file whose one import is styleChain.js by its absolute path, and the output lands in the case's scratch folder. The Vite used is the root node_modules/vite, when it is major 8
// or later.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CannotRun } from "./case.mjs";
import { sheetNames } from "./kit_sheets.mjs";
import { scratchDir } from "./scratch.mjs";

export const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const STYLE_CHAIN = path.join(REPO, "vite-plugins", "styleChain.js");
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
  const config = { root, publicDir: false, build: { outDir: out, emptyOutDir: true, cssMinify: "lightningcss" } };
  const configSource = "import { styleChain } from " + JSON.stringify(STYLE_CHAIN) + ";\n"
    + "const chain = styleChain();\n"
    + "export default { ..." + JSON.stringify(config) + ", plugins: [...chain.plugins], css: chain.css };\n";
  fs.writeFileSync(path.join(root, "vite.config.mjs"), configSource);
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

/**
 * The stylesheet the running app serves as /app.css, in the app's cascade order: the kit's verve sheets first (main.tsx evaluates App,
 * which reaches src/shared/ui/index.ts, before its own imports), then tokens.css, then src/index.css. A harness bundle maps .css to
 * empty, so none of these would reach the page otherwise.
 * Returns the css text; throws CannotRun when Vite 8 is missing or the build fails.
 */
export async function appStylesheet(t) {
  const [first, ...rest] = sheetNames();
  const root = await scratchDir(t, "app-css");
  const sheets = (names) => names.map((n) => path.join(REPO, "src/shared/ui/verve", n + ".css"));
  const entryCss = path.join(root, "app.css");
  const imports = [...sheets(rest), ...sheets([first]), path.join(REPO, "src/index.css")];
  fs.writeFileSync(entryCss, imports.map((p) => "@import " + JSON.stringify(p) + ";").join("\n") + "\n");
  const built = await buildStylesheet(t, entryCss);
  if (!built.vite) throw new CannotRun("no Vite 8 or later in node_modules/vite");
  if (built.status !== 0 || !built.css) {
    const lastLine = (built.printed.trim().split("\n").slice(-1)[0] || "").slice(0, 160);
    throw new CannotRun("Vite " + built.vite.version + " did not build the app's stylesheet (exit " + built.status + "): " + lastLine);
  }
  return built.css;
}
