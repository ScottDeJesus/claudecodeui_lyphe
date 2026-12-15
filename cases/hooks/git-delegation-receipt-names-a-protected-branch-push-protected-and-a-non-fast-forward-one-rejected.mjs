// protects: src/modules/git-panel/hooks/git-delegation/runEvidence.ts
// writes: none
// Promise: reasonFor() returns 'protected' for git's real protected-branch refusals (GitHub GH006 and GitLab "protected
// branches", each ending in "! [remote rejected] … (… hook declined)"), and still 'rejected' for a "! [rejected]"
// fetch-first / non-fast-forward refusal. runEvidence.ts is bundled from disk with the repo's aliases into scratch; nothing else runs.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { runCase, held, broken, CannotRun } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const req = createRequire(path.join(REPO, "package.json"));
const PREFIX = path.join(os.tmpdir(), "case-reason-protected-");
const PLACE = "src/modules/git-panel/hooks/git-delegation/runEvidence.ts";

function loadEsbuild() {
  for (const load of [() => req("esbuild"), () => createRequire(req.resolve("tsx"))("esbuild")]) {
    try { return load(); } catch { /* next */ }
  }
  throw new CannotRun("no esbuild: neither the repo's nor tsx's would load");
}

const TEXTS = [
  ["GitHub GH006", "protected", [
    "remote: error: GH006: Protected branch update failed for refs/heads/main.",
    "remote: error: Changes must be made through a pull request.",
    "To github.com:owner/repo.git",
    " ! [remote rejected] main -> main (protected branch hook declined)",
    "error: failed to push some refs to 'github.com:owner/repo.git'"]],
  ["GitLab protected branches", "protected", [
    "remote: GitLab: You are not allowed to push code to protected branches on this project.",
    "To gitlab.com:owner/repo.git",
    " ! [remote rejected] main -> main (pre-receive hook declined)",
    "error: failed to push some refs to 'gitlab.com:owner/repo.git'"]],
  ["fetch first", "rejected", [
    "To github.com:owner/repo.git",
    " ! [rejected]        main -> main (fetch first)",
    "error: failed to push some refs to 'github.com:owner/repo.git'",
    "hint: Updates were rejected because the remote contains work that you do",
    "hint: not have locally."]],
  ["non-fast-forward", "rejected", [
    "To github.com:owner/repo.git",
    " ! [rejected]        main -> main (non-fast-forward)",
    "error: failed to push some refs to 'github.com:owner/repo.git'",
    "hint: Updates were rejected because the tip of your current branch is behind"]],
];

await runCase(async () => {
  const dir = fs.mkdtempSync(PREFIX);
  try {
    const esbuild = loadEsbuild();
    const outfile = path.join(dir, "evidence.cjs");
    try {
      await esbuild.build({
        stdin: { contents: `export { reasonFor } from './${PLACE}';`, resolveDir: REPO, loader: "ts", sourcefile: "entry.ts" },
        bundle: true, platform: "node", format: "cjs", target: "node20", outfile,
        tsconfig: path.join(REPO, "tsconfig.json"), logLevel: "silent",
      });
    } catch (e) {
      throw new CannotRun(`bundling ${PLACE} failed — ${String(e.message).split("\n").slice(0, 3).join(" ")}`);
    }
    const { reasonFor } = createRequire(outfile)(outfile);
    if (typeof reasonFor !== "function") throw new CannotRun(`${PLACE} exports no reasonFor`);
    const wrong = [];
    for (const [label, want, lines] of TEXTS) {
      const got = reasonFor(lines.join("\n"), { kind: "tracking" });
      if (got !== want) wrong.push(`${label} reads '${got}', not '${want}'`);
    }
    if (wrong.length) return broken(`${PLACE}: ${wrong.join("; ")}`);
    return held("GH006 and GitLab protected-branch refusals read 'protected'; fetch-first and non-fast-forward read 'rejected'");
  } finally {
    if (dir.startsWith(PREFIX)) fs.rmSync(dir, { recursive: true, force: true });
  }
});