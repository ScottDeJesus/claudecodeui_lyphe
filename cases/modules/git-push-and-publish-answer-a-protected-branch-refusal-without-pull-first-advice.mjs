// protects: server/modules/git/git.routes.ts
// writes: none
// Promise: when the remote's pre-receive hook refuses a push with GitHub's GH006 "Protected branch update failed" words,
// POST /push and POST /publish answer without "newer/different commits", "pull" or "use push" advice and name the
// protected branch; a real fetch-first refusal of /push still says to pull. Judged on the real router mounted in a child
// (lib/git_router_rig.mjs) over scratch repositories and scratch bare remotes the case makes and removes.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { broken, held, runCase, CannotRun } from "../lib/case.mjs";
import { probe, unusable } from "../lib/git_router_rig.mjs";

const PREFIX = path.join(os.tmpdir(), "case-push-protected-");
const PLACE = "server/modules/git/git.routes.ts";
const HOOK = `#!/bin/sh
echo "error: GH006: Protected branch update failed for refs/heads/main." >&2
echo "error: Changes must be made through a pull request." >&2
exit 1
`;

const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=case", "-c", "user.email=case@example.invalid",
  "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

function bare(root, name) {
  const dir = path.join(root, name);
  git(root, "init", "-q", "--bare", "-b", "main", dir);
  git(dir, "config", "core.hooksPath", path.join(dir, "hooks"));
  return dir;
}

function work(root, name, remote) {
  const dir = path.join(root, name);
  git(root, "init", "-q", "-b", "main", dir);
  for (const [k, v] of [["user.name", "case"], ["user.email", "case@example.invalid"], ["commit.gpgsign", "false"]]) git(dir, "config", k, v);
  fs.writeFileSync(path.join(dir, "small.txt"), "old\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "base");
  git(dir, "remote", "add", "origin", remote);
  git(dir, "push", "-q", "-u", "origin", "main");
  return dir;
}

function ahead(dir, file) {
  fs.writeFileSync(path.join(dir, file), `${file}\n`);
  git(dir, "add", file);
  git(dir, "commit", "-q", "-m", file);
  fs.writeFileSync(path.join(dir, "small.txt"), "new\n"); // the rig's warm read wants a changed small.txt
}

const say = (r) => `${r.result.error ?? ""} — ${r.result.details ?? ""}`;

await runCase(async () => {
  const root = fs.mkdtempSync(PREFIX);
  try {
    const guarded = bare(root, "protected.git");
    const mine = work(root, "mine", guarded);
    fs.writeFileSync(path.join(guarded, "hooks", "pre-receive"), HOOK, { mode: 0o755 });
    ahead(mine, "ahead.txt");
    const tipBefore = git(guarded, "rev-parse", "main").trim();

    const open = bare(root, "open.git");
    const behind = work(root, "behind", open);
    const other = path.join(root, "other");
    git(root, "clone", "-q", open, other);
    fs.writeFileSync(path.join(other, "theirs.txt"), "theirs\n");
    git(other, "add", "-A");
    git(other, "commit", "-q", "-m", "theirs");
    git(other, "push", "-q", "origin", "main");
    ahead(behind, "mine.txt");

    const answers = {
      "/push": await probe(mine, { path: "/push", body: { project: "p" } }),
      "/publish": await probe(mine, { path: "/publish", body: { project: "p", branch: "main" } }),
    };
    const nf = await probe(behind, { path: "/push", body: { project: "p" } });
    for (const r of [...Object.values(answers), nf]) { const why = unusable(r); if (why) throw new CannotRun(why); }
    if (git(guarded, "rev-parse", "main").trim() !== tipBefore) throw new CannotRun("the scratch pre-receive hook did not refuse the push");
    if (typeof answers["/push"].result.details === "undefined") throw new CannotRun("lib/git_router_probe.ts prints no details field");

    const wrong = [];
    for (const [route, r] of Object.entries(answers)) {
      const text = say(r);
      if (r.result.status < 400) wrong.push(`${route} answered ${r.result.status} to a refused push`);
      else if (/newer commits|different commits|pull|use push/i.test(text)) wrong.push(`${route} answers a protected-branch refusal with ${JSON.stringify(text)}`);
      else if (!/protect/i.test(text)) wrong.push(`${route} answer ${JSON.stringify(text)} does not name the protected branch`);
    }
    if (!/pull/i.test(say(nf))) wrong.push(`/push answers a fetch-first refusal with ${JSON.stringify(say(nf))}, no pull advice`);
    if (wrong.length) return broken(`${PLACE}: ${wrong.join("; ")}`);
    return held(`protected refusal: /push ${JSON.stringify(say(answers["/push"]))}, /publish ${JSON.stringify(say(answers["/publish"]))}; fetch-first /push still says pull`);
  } finally {
    if (root.startsWith(PREFIX)) fs.rmSync(root, { recursive: true, force: true });
  }
});