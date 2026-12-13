// protects: .gitignore, server/.tmp-one.tsconfig.tsbuildinfo
// writes: none
//
// Card "A scratch typecheck's .tmp-one.tsconfig.tsbuildinfo was committed to server/": the auto-checkpoint commit
// 5f0dd1374 swept server/.tmp-one.tsconfig.tsbuildinfo (a one-off typecheck's build record, read by nothing) into the
// index because .gitignore covered tmp/ and .tmp/ but not *.tsbuildinfo nor a dotted .tmp-* file. This case holds the
// cure: git ls-files tracks no *.tsbuildinfo, and git check-ignore --no-index takes a build-info file at any depth and a
// dotted .tmp-* scratch file, while the real tsconfig.json files stay unignored (the patterns are not over-broad).
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken, cannotRun } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const LEFTOVER = "server/.tmp-one.tsconfig.tsbuildinfo";
const MUST_IGNORE = [LEFTOVER, "server/x.tsbuildinfo", "src/a/b.tsbuildinfo", "tsconfig.tsbuildinfo", "server/.tmp-one.tsconfig.json", ".tmp-x.json"];
const MUST_KEEP = ["tsconfig.json", "server/tsconfig.json"];

const git = (args) => spawnSync("git", ["-C", REPO, ...args], { encoding: "utf8", timeout: 30000 });

await runCase(async () => {
  const wrong = [];
  const ls = git(["ls-files", "-z"]);
  if (ls.status !== 0) return cannotRun("git ls-files exited " + ls.status + " — " + (ls.stderr || "").trim());
  const tracked = ls.stdout.split("\0").filter(Boolean);
  for (const f of tracked.filter((f) => f.endsWith(".tsbuildinfo"))) wrong.push(f + ": git ls-files still tracks it");
  for (const f of tracked.filter((f) => path.basename(f).startsWith(".tmp-"))) wrong.push(f + ": a .tmp- scratch file is tracked");
  for (const rel of MUST_IGNORE) {
    const ig = git(["check-ignore", "-q", "--no-index", "--", rel]);
    if (ig.status === 1) wrong.push(".gitignore: git check-ignore does not take " + rel + ", so a checkpoint commit can add it");
    else if (ig.status !== 0) return cannotRun("git check-ignore " + rel + " exited " + ig.status + " — " + (ig.stderr || "").trim());
  }
  for (const rel of MUST_KEEP) {
    const ig = git(["check-ignore", "-q", "--no-index", "--", rel]);
    if (ig.status === 0) wrong.push(".gitignore: it now ignores " + rel + ", a real config");
    else if (ig.status !== 1) return cannotRun("git check-ignore " + rel + " exited " + ig.status);
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("no *.tsbuildinfo or .tmp-* file is tracked; .gitignore takes " + MUST_IGNORE.join(", ") + " and keeps " + MUST_KEEP.join(", "));
});