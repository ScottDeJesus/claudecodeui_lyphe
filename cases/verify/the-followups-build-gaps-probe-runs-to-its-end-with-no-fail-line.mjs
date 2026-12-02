// protects: .verify/followups-build-gaps.mjs
// writes: none
//
// The followups build-gaps probe runs to its end: over an empty mktemp folder under /tmp it takes a .backup copy of
// ~/.cloudcli/auth.db (read only) and the live dispatcher store (read only), stages its fixture feature's finish and
// files gaps on the COPY. It once stopped at its fixture's chat lookup ("the copy holds no chat for ..."), because the
// fixture feature's chat had left auth.db. HELD is exit 0 with at least one PASS line and no FAIL line; anything else
// is BROKEN with the probe's FAIL lines or the error it stopped on. The folder is the case's own and removed by it.

import { spawnSync } from "node:child_process";
import fs from "node:fs";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");
const PROBE = ".verify/followups-build-gaps.mjs";
const PREFIX = "/tmp/build-gaps-case.";
const PROBE_TIMEOUT_MS = 240000;

runCase(async () => {
  const dir = fs.mkdtempSync(PREFIX);
  try {
    const run = spawnSync("node", ["--import", "tsx", PROBE, dir], {
      cwd: REPO,
      env: { ...process.env, TSX_TSCONFIG_PATH: "server/tsconfig.json" },
      encoding: "utf8",
      timeout: PROBE_TIMEOUT_MS,
      maxBuffer: 32 * 1024 * 1024,
    });
    const out = String(run.stdout ?? "");
    const err = String(run.stderr ?? "");
    const fails = out.split("\n").filter((l) => l.startsWith("FAIL "));
    const passes = out.split("\n").filter((l) => l.startsWith("PASS ")).length;
    if (run.status === 0 && fails.length === 0 && passes > 0) return held(PROBE + " ran to its end: " + passes + " PASS, no FAIL");
    const why = fails.length
      ? fails.slice(0, 3).join("; ")
      : (err.split("\n").find((l) => /Error/.test(l)) ?? ("no error line" + (run.error ? ", " + run.error.message : "")));
    return broken(PROBE + ": exit " + run.status + ", " + passes + " PASS — " + why.trim().slice(0, 300));
  } finally {
    if (dir.startsWith(PREFIX)) fs.rmSync(dir, { recursive: true, force: true });
  }
});
