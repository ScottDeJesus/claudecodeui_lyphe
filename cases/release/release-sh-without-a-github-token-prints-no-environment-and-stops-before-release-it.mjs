// protects: release.sh
// writes: none
//
// release.sh run with no GITHUB_TOKEN to load — a .env that holds only FOO=1, or no .env at all — and none in the
// caller's environment must not print the caller's environment: the old `export $(grep … | xargs)` ran a bare
// `export` there, which lists every exported variable with its value, secrets included. It must say GITHUB_TOKEN is
// missing on stderr, exit non-zero and never start release-it. The case runs a scratch copy of release.sh with a
// made-up secret exported and a stand-in npx (lib/release_rig.mjs).

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { RELEASE, SECRET_NAME, runRelease } from "../lib/release_rig.mjs";
import fs from "node:fs";

const SITUATIONS = [
  ["a .env holding only FOO=1", "foo-only", "FOO=1\n"],
  ["no .env", "no-env", null],
];

runCase(async (t) => {
  if (!fs.existsSync(RELEASE)) return cannotRun("no release.sh at " + RELEASE);
  const faults = [];
  const fine = [];
  for (const [words, label, dotenv] of SITUATIONS) {
    let r;
    try {
      r = await runRelease(t, { label, dotenv, token: undefined });
    } catch (error) {
      return cannotRun(words + ": " + String(error?.message ?? error));
    }
    const wrong = [];
    if (r.leaked) wrong.push("printed the caller's environment (" + SECRET_NAME + " with its value)");
    if (r.npx) wrong.push("started release-it with token [" + r.npx.token + "]");
    if (r.code === 0) wrong.push("exited 0");
    if (!(/GITHUB_TOKEN/.test(r.stderr) && /missing/i.test(r.stderr))) wrong.push("said no 'GITHUB_TOKEN missing' on stderr");
    if (wrong.length) faults.push(words + ": " + wrong.join(", "));
    else fine.push(words + " (exit " + r.code + ", " + r.said + ")");
  }
  if (faults.length) return broken("release.sh with no GITHUB_TOKEN — " + faults.join("; "));
  return held("release.sh with no GITHUB_TOKEN printed no environment, started no release-it and stopped: " + fine.join("; "));
});