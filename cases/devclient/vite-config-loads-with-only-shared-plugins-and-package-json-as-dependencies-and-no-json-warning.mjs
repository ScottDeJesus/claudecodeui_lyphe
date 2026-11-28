// protects: vite.config.js, vite-plugins/budgetRelay.js, vite-plugins/keepPageOnReconnect.js, vite-plugins/compressResponses.js, vite-plugins/precompressedAssets.js, shared/networkHosts.js, package.json
// writes: none
//
// vite.config.js as the repo holds it, loaded by the root Vite → loadConfigFromFile({ command: 'serve', mode:
// 'development' }, 'vite.config.js') → its dependencies name shared/networkHosts.js, the four vite-plugins/
// files and package.json, nothing under server/ or src/, and the load prints no warning about the package.json
// (JSON) import, so a save of a server file never restarts the dev client and a version bump still does

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const CONFIG = "vite.config.js";
const WANTED = ["shared/networkHosts.js", "vite-plugins/budgetRelay.js", "vite-plugins/keepPageOnReconnect.js",
  "vite-plugins/compressResponses.js", "vite-plugins/precompressedAssets.js", "package.json"];

runCase(async () => {
  const script = "import { loadConfigFromFile } from 'vite'; const r = await loadConfigFromFile({ command: 'serve', mode: 'development' }, " + JSON.stringify(CONFIG) + "); console.log('DEPS ' + JSON.stringify(r.dependencies)); process.exit(0)";
  const ran = spawnSync(process.execPath, ["--input-type=module", "-e", script], { cwd: REPO, encoding: "utf8", timeout: 90000 });
  const line = String(ran.stdout).split("\n").find((l) => l.startsWith("DEPS "));
  if (!line) return broken("loadConfigFromFile printed no dependencies (exit " + ran.status + "): " + String(ran.stderr || ran.stdout).trim().slice(0, 200));
  const deps = JSON.parse(line.slice(5)).map((d) => path.relative(REPO, path.resolve(REPO, d)));
  const missing = WANTED.filter((w) => !deps.includes(w));
  if (missing.length) return broken("the config's dependencies lack " + missing.join(", ") + " (they are " + deps.join(" ") + ")");
  const outside = deps.filter((d) => /^(server|src)\//.test(d));
  if (outside.length) return broken("the config depends on " + outside.join(", ") + ": a builder's save there restarts the dev client");
  const said = (String(ran.stderr) + "\n" + String(ran.stdout).split("\n").filter((l) => !l.startsWith("DEPS ")).join("\n")).split("\n")
    .filter((l) => /package\.json|\bjson\b/i.test(l) && !/ExperimentalWarning/.test(l));
  if (said.length) return broken("loading the config warned: " + said[0].trim().slice(0, 200));
  return held("the config's dependencies are " + deps.join(" ") + "; no JSON warning");
});
