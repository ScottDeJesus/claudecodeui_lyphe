// On a free sunset slot (2-9) with the live tree → bash .verify/cerberus-run-output-quiet.sh runs from the repo root on its scratch center and is stopped once it prints its "== 3." line → step 2 ends with no FAIL line: the need of the running fix shows its run with result null, the harness moves on to step 3, and nothing of the slot is left claimed.
//
// protects: .verify/cerberus-run-output-quiet.sh, server/modules/cerberus/read-model/run-views.ts, server/modules/cerberus/read-model/check-views.ts, server/modules/cerberus/runs.service.ts
// writes: none
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { spawn } from "node:child_process";
import fs from "node:fs";

const REPO = "/home/lyphe/.claude/claudecodeui_lyphe";
const HARNESS = ".verify/cerberus-run-output-quiet.sh";
const SLOTS = [9, 8, 7, 6, 5, 4, 3, 2]; // slot 1 is the harness's default, the one a hand run takes
const DEADLINE_MS = 250000; // under the suite's 300 s, with room for the harness's own stop
const KILL_GRACE_MS = 30000;
const REFUSED = /held by another probe|already listening|already claimed|Could not create the claim/;
const SAW = 200;

/** Run the harness on one slot; stop it (its EXIT trap stops the scratch center) once it prints step 3's line. */
function runToStepThree(slot, deadline) {
  return new Promise((resolve) => {
    const child = spawn("bash", [HARNESS], { cwd: REPO, env: { ...process.env, SUNSET_SLOT: String(slot) }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "", reached = false, timedOut = false, stopping = false;
    const stop = () => {
      if (stopping) return;
      stopping = true;
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), KILL_GRACE_MS).unref();
    };
    const timer = setTimeout(() => { timedOut = true; stop(); }, Math.max(1000, deadline - Date.now()));
    child.stdout.on("data", (d) => { out += d; if (!reached && /^== 3\./m.test(out)) { reached = true; stop(); } });
    child.stderr.on("data", (d) => { err += d; });
    child.on("close", (code) => { clearTimeout(timer); resolve({ out, err, code, reached, timedOut }); });
  });
}

runCase(async () => {
  if (!fs.existsSync(REPO + "/" + HARNESS)) return broken(HARNESS + " is gone");
  if (!fs.existsSync(REPO + "/scripts/sunset-probe.sh")) return cannotRun("scripts/sunset-probe.sh, the launcher the harness sources, is not there");
  const deadline = Date.now() + DEADLINE_MS;
  for (const slot of SLOTS) {
    const claim = "/tmp/sunset" + slot + "-claim";
    if (fs.existsSync(claim)) continue;
    if (Date.now() > deadline - 60000) break;
    const r = await runToStepThree(slot, deadline);
    if (!/^== /m.test(r.out) && REFUSED.test(r.err)) continue;
    let left = "";
    if (fs.existsSync(claim)) {
      try { fs.rmdirSync(claim); } catch { /* not empty: left for its owner */ }
      left = " (the harness's stop left the slot " + slot + " claim)";
    }
    const steps = r.out.split("\n").filter((l) => l.startsWith("== "));
    const last = steps.length ? steps[steps.length - 1] : "before its first step";
    const errLines = r.err.split("\n").filter(Boolean);
    const fail = errLines.find((l) => l.startsWith("FAIL:")) || errLines.slice(-1)[0] || "";
    if (r.reached && !/^FAIL:/m.test(r.err)) {
      const pass = r.out.split("\n").filter((l) => l.startsWith("PASS:")).slice(-1)[0] || "";
      return held(HARNESS + " on slot " + slot + " got through step 2 to step 3: " + pass.slice(0, SAW) + left);
    }
    return broken(HARNESS + " on slot " + slot + " stopped in " + last.slice(0, 90) + ": " + (r.timedOut ? "no step 3 within " + DEADLINE_MS / 1000 + " s; " : "") + (fail ? fail.slice(0, SAW) : "exit " + r.code) + left);
  }
  return cannotRun("no free sunset slot of 2-9 within the case's time");
});
