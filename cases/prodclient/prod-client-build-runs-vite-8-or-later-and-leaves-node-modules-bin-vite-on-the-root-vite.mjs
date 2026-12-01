// protects: scripts/prod-client-build.sh, package.json, package-lock.json
// writes: none
//
// scripts/prod-client-build.sh as the repo holds it → its one NODE_ENV=production CLOUDCLI_PRECOMPRESS=1
// CLOUDCLI_PRECOMPRESS_PREVIOUS="$PREVIOUS_DIR" … build --outDir "$OUT" --emptyOutDir --logLevel error command (its
// continuation line joined) is read and its Vite asked --version → it answers vite/8 or later, and
// node_modules/.bin/vite, the path both live client units start, still resolves to node_modules/vite/bin/vite.js of
// the package named vite (never an npm alias)

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const SCRIPT = path.join(REPO, "scripts/prod-client-build.sh");

runCase(async () => {
  const source = fs.readFileSync(SCRIPT, "utf8").replace(/\\\n\s*/g, "");
  const line = /^NODE_ENV=production CLOUDCLI_PRECOMPRESS=1 CLOUDCLI_PRECOMPRESS_PREVIOUS="\$PREVIOUS_DIR" (\S+(?: \S+)?) build --outDir "\$OUT" --emptyOutDir --logLevel error$/m.exec(source);
  if (!line) return broken("scripts/prod-client-build.sh has no NODE_ENV=production CLOUDCLI_PRECOMPRESS=1 CLOUDCLI_PRECOMPRESS_PREVIOUS=\"$PREVIOUS_DIR\" <vite> build --outDir \"$OUT\" --emptyOutDir --logLevel error line");
  const asked = spawnSync("bash", ["-c", line[1] + " --version"], { cwd: REPO, encoding: "utf8", timeout: 30000 });
  const version = /vite\/(\d+)\.(\d+)\.(\d+)/.exec(String(asked.stdout));
  if (!version) return broken("the build line's " + line[1] + " --version answered " + JSON.stringify(String(asked.stdout + asked.stderr).trim().slice(0, 120)));
  if (Number(version[1]) < 8) return broken("the build line runs " + line[1] + ", which is vite/" + version.slice(1).join("."));
  const bin = path.join(REPO, "node_modules/.bin/vite");
  let target = "missing";
  try { target = fs.realpathSync(bin); } catch {}
  if (target !== path.join(REPO, "node_modules/vite/bin/vite.js")) return broken("node_modules/.bin/vite resolves to " + target + ", not node_modules/vite/bin/vite.js");
  const name = JSON.parse(fs.readFileSync(path.join(REPO, "node_modules/vite/package.json"), "utf8")).name;
  if (name !== "vite") return broken("node_modules/vite holds the package " + name);
  return held("the build line runs " + line[1] + " (vite/" + version.slice(1).join(".") + "); node_modules/.bin/vite is node_modules/vite/bin/vite.js of the package vite");
});
