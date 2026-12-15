// protects: server/modules/git/git.routes.ts
// writes: none
// Promise: when the local and remote branches each hold a commit the other lacks and no pull.rebase/pull.ff is set,
// git refuses `git pull` with "Need to specify how to reconcile divergent branches" — and POST /pull answers
// "Branches have diverged" with its own advice, not the generic "Pull failed". Judged on the real router mounted in a
// child (lib/git_router_rig.mjs) over scratch repositories and a scratch bare remote the case makes and removes; the
// box's global and system git config are shut out (GIT_CONFIG_GLOBAL=/dev/null, GIT_CONFIG_NOSYSTEM=1) so a pull.rebase
// set there cannot hide the refusal.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { broken, held, runCase, CannotRun } from "../lib/case.mjs";
import { probe } from "../lib/git_router_rig.mjs";

const PREFIX = path.join(os.tmpdir(), "case-git-diverge-");
const PLACE = "server/modules/git/git.routes.ts";
process.env.GIT_CONFIG_GLOBAL = "/dev/null";
process.env.GIT_CONFIG_NOSYSTEM = "1";
process.env.GIT_TERMINAL_PROMPT = "0";

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
function configure(dir) {
  for (const [k, v] of [["user.name", "case"], ["user.email", "case@example.invalid"], ["commit.gpgsign", "false"], ["core.hooksPath", "/dev/null"]]) git(dir, "config", k, v);
}
function commitFile(dir, file) {
  fs.writeFileSync(path.join(dir, file), `${file}\n`);
  git(dir, "add", file);
  git(dir, "commit", "-q", "-m", file);
}

await runCase(async () => {
  const root = fs.mkdtempSync(PREFIX);
  try {
    const open = path.join(root, "open.git");
    git(root, "init", "-q", "--bare", "-b", "main", open);
    const seed = path.join(root, "seed");
    git(root, "init", "-q", "-b", "main", seed);
    configure(seed);
    commitFile(seed, "small.txt");
    git(seed, "remote", "add", "origin", open);
    git(seed, "push", "-q", "-u", "origin", "main");
    const mine = path.join(root, "mine");
    git(root, "clone", "-q", open, mine);
    configure(mine);
    commitFile(seed, "theirs.txt");
    git(seed, "push", "-q", "origin", "main");
    commitFile(mine, "mine.txt");
    const head = git(mine, "rev-parse", "HEAD").trim();

    const twin = spawnSync("git", ["pull", "origin", "main"], { cwd: mine, encoding: "utf8", timeout: 30000 });
    const words = `${twin.stdout ?? ""}\n${twin.stderr ?? ""}`;
    if (twin.status === 0 || !/divergent|diverged/i.test(words)) throw new CannotRun(`git here does not refuse a divergent pull: exit ${twin.status} ${words.replace(/\s+/g, " ").slice(0, 200)}`);
    if (git(mine, "rev-parse", "HEAD").trim() !== head) throw new CannotRun("the twin pull changed the scratch branch");

    const a = await probe(mine, { path: "/pull", body: { project: "p" } });
    if (!a.result) throw new CannotRun(`the router probe printed no answer (exit ${a.code}): ${a.stderr.replace(/\s+/g, " ")}`);
    const say = `${a.result.status} ${a.result.error ?? ""} — ${a.result.details ?? ""}`;
    const gitLine = words.split("\n").find((l) => /divergent|diverged/i.test(l))?.trim() ?? "";
    if (!/diverged/i.test(a.result.error ?? "")) return broken(`${PLACE}: /pull answered ${JSON.stringify(say)} when git said ${JSON.stringify(gitLine)}`);
    return held(`/pull answered ${JSON.stringify(say)} to git's ${JSON.stringify(gitLine)}`);
  } finally {
    if (root.startsWith(PREFIX)) fs.rmSync(root, { recursive: true, force: true });
  }
});