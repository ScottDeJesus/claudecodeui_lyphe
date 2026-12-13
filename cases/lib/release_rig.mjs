// release_rig.mjs — release.sh run as the operator runs it, from a scratch copy, with npx stood in for on PATH.
//
//   import { runRelease, SECRET_VALUE } from "../lib/release_rig.mjs";
//   const r = await runRelease(t, { label: "no-env", dotenv: null, token: undefined });
//   // r: { code, stdout, stderr, said, leaked, npx: null | { token } }
//
// The repo's release.sh is copied into a scratch folder and run there with bash, so the .env it reads is the one
// the case wrote (or none), whether it reads .env from the cwd or from its own folder. The stand-in npx prints the
// GITHUB_TOKEN it was handed and exits 0: nothing is published. The caller's environment carries a made-up secret
// and no GITHUB_TOKEN unless the case hands one; `leaked` says whether that secret reached stdout or stderr.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { scratchDir } from "./scratch.mjs";

export const RELEASE = "/home/lyphe/.claude/claudecodeui_lyphe/release.sh";
export const SECRET_NAME = "CASE_RELEASE_FAKE_SECRET";
export const SECRET_VALUE = "shown-only-if-the-environment-leaks-7f3a";
const MARK = "NPX_STAND_IN_RAN";
const STAND_IN = "#!/bin/sh\nprintf '" + MARK + " token=[%s]\\n' \"$GITHUB_TOKEN\"\nexit 0\n";

/** runRelease — one run of a scratch copy of release.sh; dotenv null means no .env at all. */
export async function runRelease(t, { label, dotenv, token }) {
  const dir = await scratchDir(t, "release-" + label);
  const bin = path.join(dir, "bin");
  const work = path.join(dir, "work");
  fs.mkdirSync(bin);
  fs.mkdirSync(work);
  fs.writeFileSync(path.join(bin, "npx"), STAND_IN, { mode: 0o755 });
  fs.copyFileSync(RELEASE, path.join(work, "release.sh"));
  if (dotenv !== null) fs.writeFileSync(path.join(work, ".env"), dotenv);
  const env = { ...process.env };
  for (const key of ["GITHUB_TOKEN", "BASH_ENV", "ENV", "CDPATH"]) delete env[key];
  env[SECRET_NAME] = SECRET_VALUE;
  env.PATH = bin + ":" + (process.env.PATH ?? "/usr/bin:/bin");
  if (token !== undefined) env.GITHUB_TOKEN = token;
  const run = spawnSync("bash", [path.join(work, "release.sh"), "--dry-run"], {
    cwd: work, env, encoding: "utf8", input: "", timeout: 30000,
  });
  if (run.error) throw new Error("bash release.sh did not run: " + run.error.message);
  const stdout = String(run.stdout ?? "");
  const stderr = String(run.stderr ?? "");
  const ran = stdout.match(new RegExp(MARK + " token=\\[(.*)\\]"));
  return {
    code: run.status,
    stdout,
    stderr,
    said: (stderr || stdout).replace(/\s+/g, " ").trim().slice(0, 160),
    leaked: (stdout + stderr).includes(SECRET_VALUE),
    npx: ran ? { token: ran[1] } : null,
  };
}