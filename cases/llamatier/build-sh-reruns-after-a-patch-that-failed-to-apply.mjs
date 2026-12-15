// protects: deploy/llama-tier/build.sh
// writes: none
// build.sh says "Safe to run again: every step converges". A patch that fails under git am leaves .git/rebase-apply in the
// clone; the next run's checkout --force, reset --hard and clean -fdx do not remove it, so its git am stops with "previous
// rebase directory .git/rebase-apply still exists" even once the patch is fixed. This case lifts fetch_pinned_source and
// apply_patches out of build.sh, runs them over a throwaway clone left mid-am, and asks the good patch to apply.
// Nothing outside its own mkdtemp folder is touched; no network (the pin is already in the throwaway clone).

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BUILD_SH = process.env.CASE_BUILD_SH || path.join(REPO, "deploy/llama-tier/build.sh");

const BAD = "From 0000000000000000000000000000000000000000 Mon Sep 17 00:00:00 2001\nFrom: a <a@b>\nSubject: [PATCH] bad\n\n---\ndiff --git a/g b/g\n--- a/g\n+++ b/g\n@@ -1 +1,2 @@\n x\n+y\n";
const GOOD = "From 0000000000000000000000000000000000000000 Mon Sep 17 00:00:00 2001\nFrom: a <a@b>\nSubject: [PATCH] good\n\n---\ndiff --git a/h b/h\nnew file mode 100644\n--- /dev/null\n+++ b/h\n@@ -0,0 +1 @@\n+h\n";

function lift(src, fn) {
  const m = src.match(new RegExp("^" + fn + "\\(\\) \\{[\\s\\S]*?^\\}", "m"));
  return m ? m[0] : null;
}

const SCRIPT = `set -u
cd "$R" && git init -q . && echo x > f && git add f || exit 90
C=$(git commit-tree -m base "$(git write-tree)") && git update-ref HEAD "$C" && git reset -q --hard || exit 91
git am --quiet "$W/bad.patch" >/dev/null 2>&1 && exit 92
[ -d .git/rebase-apply ] || exit 93
PIN_COMMIT=$C SRC_DIR=$R UPSTREAM_URL=/nonexistent
log() { :; }
eval "$FUNCS"
( fetch_pinned_source && apply_patches ) 2>&1; rc=$?
[ -f "$R/h" ] || rc=\${rc/#0/94}
echo "rc=$rc"
`;

runCase(async () => {
  const src = fs.readFileSync(BUILD_SH, "utf8");
  const f1 = lift(src, "fetch_pinned_source"), f2 = lift(src, "apply_patches");
  if (!f1 || !f2) return broken("build.sh has no fetch_pinned_source or apply_patches to run");
  const W = fs.mkdtempSync(path.join(os.tmpdir(), "case-tier-am-"));
  try {
    const R = path.join(W, "src");
    fs.mkdirSync(R);
    fs.mkdirSync(path.join(W, "patches"));
    fs.writeFileSync(path.join(W, "bad.patch"), BAD);
    fs.writeFileSync(path.join(W, "patches", "0001-good.patch"), GOOD);
    const env = { ...process.env, R, W, HERE: W, FUNCS: f1 + "\n" + f2,
      GIT_AUTHOR_NAME: "c", GIT_AUTHOR_EMAIL: "c@c", GIT_COMMITTER_NAME: "c", GIT_COMMITTER_EMAIL: "c@c", GIT_CONFIG_GLOBAL: "/dev/null" };
    const r = spawnSync("bash", ["-c", SCRIPT], { encoding: "utf8", env, timeout: 60000 });
    const out = String(r.stdout || "") + String(r.stderr || "");
    const rc = (out.match(/rc=(\d+)/) || [])[1];
    if (rc === undefined) return broken("the setup did not finish: " + out.trim().split("\n").pop());
    if (["90", "91", "92", "93"].includes(rc)) throw new Error("setup step failed (" + rc + "): " + out.trim().split("\n").pop());
    if (rc !== "0") return broken("after a failed git am, the re-run stops (" + rc + "): " + (out.split("\n").find((l) => /fatal|error/.test(l)) || out.trim()));
    return held("a re-run after a failed git am resets the clone and applies the good patch");
  } finally {
    fs.rmSync(W, { recursive: true, force: true });
  }
});