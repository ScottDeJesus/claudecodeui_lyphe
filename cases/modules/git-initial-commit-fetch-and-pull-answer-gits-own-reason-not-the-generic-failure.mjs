// protects: server/modules/git/git.routes.ts
// writes: none
// Promise: when git itself refuses an action, /initial-commit, /fetch and /pull answer the reason git gave — read from
// git's stderr AND stdout (spawnAsync's Error message only names the command) — with each route's own friendly sentence,
// never the generic failure text: nothing to commit (stdout), no origin remote, an unresolvable host, uncommitted local
// changes in the way, a merge conflict (stdout). Judged on the real router mounted in a child (lib/git_router_rig.mjs)
// over scratch repositories and a scratch bare remote the case makes and removes. The host check runs only where git
// on this box really says "Could not resolve hostname" for a .invalid host, and the held line says whether it ran.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { broken, held, runCase, CannotRun } from "../lib/case.mjs";
import { probe } from "../lib/git_router_rig.mjs";

const PREFIX = path.join(os.tmpdir(), "case-git-reason-");
const PLACE = "server/modules/git/git.routes.ts";
const NOHOST = "git@nohost.invalid:case/x.git";
process.env.GIT_SSH_COMMAND = "ssh -o BatchMode=yes -o ConnectTimeout=5";
process.env.GIT_TERMINAL_PROMPT = "0";

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const said = (cwd, ...args) => { const r = spawnSync("git", args, { cwd, encoding: "utf8", timeout: 30000 }); return `${r.stdout ?? ""}\n${r.stderr ?? ""}`; };

function configure(dir) {
  for (const [k, v] of [["user.name", "case"], ["user.email", "case@example.invalid"], ["commit.gpgsign", "false"],
    ["pull.rebase", "false"], ["core.hooksPath", "/dev/null"]]) git(dir, "config", k, v);
}

function repo(root, name, { commit = true, remote = null } = {}) {
  const dir = path.join(root, name);
  git(root, "init", "-q", "-b", "main", dir);
  configure(dir);
  if (commit) {
    fs.writeFileSync(path.join(dir, "small.txt"), "old\n");
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "base");
  }
  if (remote) git(dir, "remote", "add", "origin", remote);
  return dir;
}

function clone(root, from, name) {
  const dir = path.join(root, name);
  git(root, "clone", "-q", from, dir);
  configure(dir);
  return dir;
}

const say = (r) => `${r.result.status} ${r.result.error ?? ""} — ${r.result.details ?? ""}`;

await runCase(async () => {
  const root = fs.mkdtempSync(PREFIX);
  try {
    const empty = repo(root, "empty", { commit: false });
    const lone = repo(root, "lone");
    const far = repo(root, "far", { remote: NOHOST });

    const open = path.join(root, "open.git");
    git(root, "init", "-q", "--bare", "-b", "main", open);
    const seed = repo(root, "seed", { remote: open });
    git(seed, "push", "-q", "-u", "origin", "main");
    const dirty = clone(root, open, "dirty");
    const mine = clone(root, open, "mine");
    fs.writeFileSync(path.join(seed, "small.txt"), "theirs\n");
    git(seed, "commit", "-q", "-am", "theirs");
    git(seed, "push", "-q", "origin", "main");
    fs.writeFileSync(path.join(dirty, "small.txt"), "local\n");
    const dirtyHead = git(dirty, "rev-parse", "HEAD").trim();
    fs.writeFileSync(path.join(mine, "small.txt"), "mine\n");
    git(mine, "commit", "-q", "-am", "mine");

    const hostReal = /Could not resolve hostname/i.test(said(far, "fetch", "origin"));

    const asks = [
      ["/initial-commit on a repository with nothing to commit", empty, "/initial-commit", (r) => r.status === 400 && /nothing to commit/i.test(r.error ?? "")],
      ["/fetch with no origin remote", lone, "/fetch", (r) => /no remote repository configured/i.test(r.details ?? "")],
      ["/pull with no origin remote", lone, "/pull", (r) => /remote not configured/i.test(r.error ?? "")],
      ["/pull over uncommitted local changes", dirty, "/pull", (r) => /uncommitted changes/i.test(r.error ?? "")],
      ["/pull into a merge conflict", mine, "/pull", (r) => /merge conflicts/i.test(r.error ?? "")],
    ];
    if (hostReal) {
      asks.push(["/fetch to an unresolvable host", far, "/fetch", (r) => /unable to connect/i.test(r.details ?? "")]);
      asks.push(["/pull from an unresolvable host", far, "/pull", (r) => /network error/i.test(r.error ?? "")]);
    }
    // /pull on `mine` merges into conflict, so the two /pull probes on separate repos may run beside the rest.
    const answers = await Promise.all(asks.map(([, dir, route]) => probe(dir, { path: route, body: { project: "p" } })));
    answers.forEach((a, i) => {
      if (!a.result) throw new CannotRun(`the router probe for ${asks[i][0]} printed no answer (exit ${a.code}): ${a.stderr.replace(/\s+/g, " ")}`);
    });

    if (spawnSync("git", ["rev-parse", "--verify", "-q", "HEAD"], { cwd: empty }).status === 0) throw new CannotRun("/initial-commit made a commit in the empty repository: git did not refuse");
    if (!git(mine, "ls-files", "-u").trim()) throw new CannotRun("the scratch /pull did not end in a merge conflict");
    if (fs.readFileSync(path.join(dirty, "small.txt"), "utf8") !== "local\n" || git(dirty, "rev-parse", "HEAD").trim() !== dirtyHead) {
      throw new CannotRun("git did not refuse the /pull over uncommitted changes");
    }

    const wrong = [];
    answers.forEach((a, i) => {
      const [label, , , ok] = asks[i];
      if (!ok(a.result)) wrong.push(`${label} answered ${JSON.stringify(say(a))}`);
    });
    if (wrong.length) return broken(`${PLACE}: ${wrong.join("; ")}`);
    return held(`${answers.map((a, i) => `${asks[i][2]} ${JSON.stringify(say(a))}`).join("; ")}${hostReal ? "" : "; host check skipped: git here does not say Could not resolve hostname"}`);
  } finally {
    if (root.startsWith(PREFIX)) fs.rmSync(root, { recursive: true, force: true });
  }
});