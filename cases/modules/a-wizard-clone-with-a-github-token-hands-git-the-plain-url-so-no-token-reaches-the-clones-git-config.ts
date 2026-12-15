// protects: server/modules/projects/services/project-clone.service.ts
// writes: none
// Card b-153: the wizard's clone (startCloneProject, GET /api/projects/clone-progress) once put the GitHub token into
// the clone URL's username, and git stores the URL it is given as remote.origin.url, so the token sat in plain text in
// <clone>/.git/config. The service is driven here with every dependency stubbed (no git runs, no project is
// registered, the database paths point at a scratch folder): the URL handed to spawnGitClone must carry no userinfo
// and no token, for a new token and for a stored one; an SSH URL passes unchanged; a failed clone's message carries
// no token.
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const MODULE = path.join(ROOT, "server/modules/projects/services/project-clone.service.ts");
const NEW_TOKEN = "ghp_CASEnewTOKEN0000000000000000000001";
const STORED_TOKEN = "ghp_CASEstoredTOKEN000000000000000002";
const HTTPS = "https://github.com/octocat/Hello-World";
const SSH = "git@github.com:octocat/Hello-World.git";

function fakeGit(code: number, stderr = "") {
  const proc: any = new EventEmitter();
  proc.stdout = new EventEmitter();
  proc.stderr = new EventEmitter();
  proc.kill = () => {};
  setImmediate(() => {
    if (stderr) proc.stderr.emit("data", stderr);
    proc.emit("close", code);
  });
  return proc;
}

runCase(async () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "case-b153-"));
  process.env.DATABASE_PATH = path.join(scratch, "auth.db");
  process.env.CERBERUS_DB_PATH = path.join(scratch, "cerberus.db");
  try {
    let mod: any;
    try { mod = await import(pathToFileURL(MODULE).href); }
    catch (e: any) { return cannotRun("project-clone.service.ts would not load: " + String(e?.message ?? e).split("\n")[0]); }
    if (typeof mod.startCloneProject !== "function") return cannotRun("project-clone.service.ts exports no startCloneProject");

    const run = async (label: string, input: Record<string, unknown>, exit: number, stderr = "") => {
      const seen: unknown[][] = [];
      const deps = {
        validatePath: async () => ({ valid: true, resolvedPath: path.join(scratch, label) }),
        ensureDirectory: async () => {},
        pathExists: async () => false,
        removePath: async () => {},
        getGithubTokenById: async () => ({ github_token: STORED_TOKEN }),
        spawnGitClone: (...args: unknown[]) => { seen.push(args); return fakeGit(exit, stderr); },
        registerProject: async () => ({ project: {} }),
        logError: () => {},
      };
      const op = await mod.startCloneProject(
        { workspacePath: path.join(scratch, label), userId: 1, ...input },
        { onProgress: () => {}, onComplete: () => {} },
        deps,
      );
      let failure = "";
      try { await op.waitForCompletion; } catch (e: any) { failure = String(e?.message ?? e); }
      return { url: String(seen[0]?.[0] ?? ""), failure, calls: seen.length };
    };

    const wrong: string[] = [];
    const plain = (label: string, url: string, token: string) => {
      if (url.includes(token)) { wrong.push(`project-clone.service.ts: ${label} handed git a URL holding the token (${url.replace(token, "<token>")})`); return; }
      try {
        const u = new URL(url);
        if (u.username || u.password) wrong.push(`project-clone.service.ts: ${label} handed git a URL with userinfo (${u.username ? "a username" : ""}${u.password ? " a password" : ""})`);
      } catch { wrong.push(`project-clone.service.ts: ${label} handed git "${url}", not an https URL`); }
    };

    const fresh = await run("new", { githubUrl: HTTPS, newGithubToken: NEW_TOKEN }, 0);
    if (fresh.calls !== 1) wrong.push(`project-clone.service.ts: a clone with a new token called spawnGitClone ${fresh.calls} times`);
    else plain("a clone with a new token", fresh.url, NEW_TOKEN);

    const stored = await run("stored", { githubUrl: HTTPS, githubTokenId: 7 }, 0);
    if (stored.calls !== 1) wrong.push(`project-clone.service.ts: a clone with a stored token called spawnGitClone ${stored.calls} times`);
    else plain("a clone with a stored token", stored.url, STORED_TOKEN);

    const ssh = await run("ssh", { githubUrl: SSH, newGithubToken: NEW_TOKEN }, 0);
    if (ssh.url !== SSH) wrong.push(`project-clone.service.ts: an SSH URL reached git as "${ssh.url.replace(NEW_TOKEN, "<token>")}", not unchanged`);

    const failed = await run("failed", { githubUrl: HTTPS, newGithubToken: NEW_TOKEN }, 128,
      `fatal: unable to access 'https://${NEW_TOKEN}@github.com/octocat/Hello-World/': The requested URL returned error: 500`);
    if (!failed.failure) wrong.push("project-clone.service.ts: a clone git ended with 128 did not fail");
    else if (failed.failure.includes(NEW_TOKEN)) wrong.push("project-clone.service.ts: a failed clone's message carries the token");

    if (wrong.length) return broken(wrong.join("; "));
    return held(`a new and a stored token each reached git as the plain URL ${fresh.url} with no userinfo; the SSH URL passed unchanged; a failed clone's message held no token`);
  } finally {
    if (scratch.startsWith(path.join(os.tmpdir(), "case-b153-"))) fs.rmSync(scratch, { recursive: true, force: true });
  }
});
