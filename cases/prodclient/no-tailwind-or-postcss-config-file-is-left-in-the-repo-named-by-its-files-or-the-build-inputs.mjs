// protects: scripts/prod-client-build.sh, .npmignore, cases/prodclient, src
// writes: none
//
// The repo after the Tailwind 4 switch → scripts/prod-client-build.sh --inputs is run, the repo root is listed and
// git grep searches every file but Markdown and package-lock.json → no Tailwind or PostCSS config file stands at the
// root, --inputs names neither, and no file (a comment in src, a case's protects: header, a script, .npmignore) names
// either: the theme lives in src/tailwind and the chain in vite-plugins/styleChain.js. The two names are assembled
// below from their words so this file never names them itself.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const NAMES = ["tailwind", "postcss"].map((word) => word + ".config");

runCase(async () => {
  const inputs = spawnSync("bash", ["scripts/prod-client-build.sh", "--inputs"], { cwd: REPO, encoding: "utf8", timeout: 30000 });
  if (inputs.status !== 0) return cannotRun("scripts/prod-client-build.sh --inputs exited " + inputs.status + ": " + String(inputs.stderr).trim().slice(0, 160));
  const listed = inputs.stdout.split("\n").filter((line) => NAMES.some((name) => line.startsWith(name)));
  if (listed.length) return broken("scripts/prod-client-build.sh --inputs still names " + listed.join(", "));
  const standing = fs.readdirSync(REPO).filter((entry) => NAMES.some((name) => entry.startsWith(name + ".")));
  if (standing.length) return broken("the repo root still holds " + standing.join(", "));
  // The file tree's icon map keys files by name in the projects it shows (another repo's config gets its icon); a key
  // there is not a pointer at this repo's build, so that one file is not searched.
  const pattern = NAMES.map((name) => name.replace(".", "\\.")).join("|");
  const grep = spawnSync("git", ["grep", "-n", "-I", "--untracked", "-E", pattern, "--", ".", ":!*.md", ":!package-lock.json", ":!src/modules/file-tree/utils/fileIcons.ts"], { cwd: REPO, encoding: "utf8", timeout: 60000 });
  if (grep.status === 0) {
    const lines = grep.stdout.trim().split("\n");
    return broken(lines.length + " line(s) still name an old home: " + lines.slice(0, 4).map((line) => line.slice(0, 90)).join(" | "));
  }
  if (grep.status !== 1) return cannotRun("git grep exited " + grep.status + ": " + String(grep.stderr).trim().slice(0, 160));
  return held("--inputs lists " + inputs.stdout.trim().split("\n").length + " paths, neither config among them; no config file at the root; git grep finds no file naming either");
});
