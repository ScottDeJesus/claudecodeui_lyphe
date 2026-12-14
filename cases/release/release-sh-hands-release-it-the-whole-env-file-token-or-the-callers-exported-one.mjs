// protects: release.sh
// writes: none
//
// release.sh hands release-it the GITHUB_TOKEN whole. A .env line `GITHUB_TOKEN=ghp_case a b=c` (spaces and an
// equals sign in the value, under a commented-out GITHUB_TOKEN line) must reach release-it as exactly
// `ghp_case a b=c` — xargs word-splitting cut it at the first space and exported `b=c` beside it. With no .env, a
// GITHUB_TOKEN the caller already exported must still reach release-it (CI-style runs). Neither run may print the
// caller's environment. The case runs a scratch copy of release.sh with a stand-in npx (lib/release_rig.mjs).

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { RELEASE, SECRET_NAME, runRelease } from "../lib/release_rig.mjs";
import fs from "node:fs";

const FILE_TOKEN = "ghp_case a b=c";
const CALLER_TOKEN = "ghp_from_the_callers_environment";
const SITUATIONS = [
  ["a .env whose token holds spaces and an '='", "spaced", "# GITHUB_TOKEN=commented-out\nFOO=1\nGITHUB_TOKEN=" + FILE_TOKEN + "\n", undefined, FILE_TOKEN],
  ["no .env and GITHUB_TOKEN exported by the caller", "caller", null, CALLER_TOKEN, CALLER_TOKEN],
];

runCase(async (t) => {
  if (!fs.existsSync(RELEASE)) return cannotRun("no release.sh at " + RELEASE);
  const faults = [];
  const fine = [];
  for (const [words, label, dotenv, token, want] of SITUATIONS) {
    let r;
    try {
      r = await runRelease(t, { label, dotenv, token });
    } catch (error) {
      return cannotRun(words + ": " + String(error?.message ?? error));
    }
    const wrong = [];
    if (r.leaked) wrong.push("printed the caller's environment (" + SECRET_NAME + " with its value)");
    if (!r.npx) wrong.push("never started release-it (exit " + r.code + ", " + r.said + ")");
    else if (r.npx.token !== want) wrong.push("handed release-it [" + r.npx.token + "], not [" + want + "]");
    if (wrong.length) faults.push(words + ": " + wrong.join(", "));
    else fine.push(words + " → [" + r.npx.token + "]");
  }
  if (faults.length) return broken("release.sh token — " + faults.join("; "));
  return held("release.sh handed release-it the whole token and printed no environment: " + fine.join("; "));
});