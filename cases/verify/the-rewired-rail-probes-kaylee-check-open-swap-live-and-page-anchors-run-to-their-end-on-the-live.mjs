// The dev client on :5183 is up with the views rail deleted and probes rewired by card c-1907 -> .verify/kaylee-workspace-check-open.mjs, .verify/swap-live.mjs and .verify/page-anchors-live.mjs each run to their end against it (or are retired) -> each one that still stands exits 0 with no FAIL line, so none dies on a selector the app no longer draws or on a current-place guess the rail does not light.
//
// protects: .verify/kaylee-workspace-check-open.mjs, .verify/swap-live.mjs, .verify/page-anchors-live.mjs, .verify/lib/console.mjs
// writes: none
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { spawn } from "node:child_process";
import fs from "node:fs";

const APP = "/home/lyphe/.claude/claudecodeui_lyphe";
const PROBES = ["kaylee-workspace-check-open.mjs", "swap-live.mjs", "page-anchors-live.mjs"];
const LIMIT_MS = 230000;

/** Run one probe as a child; answer its exit and the line it died on. */
function runProbe(file) {
  return new Promise((resolve) => {
    const child = spawn("node", [".verify/" + file], { cwd: APP, stdio: ["ignore", "pipe", "pipe"] });
    let text = "";
    child.stdout.on("data", (d) => { text += d; });
    child.stderr.on("data", (d) => { text += d; });
    const timer = setTimeout(() => child.kill("SIGKILL"), LIMIT_MS);
    child.on("close", (code) => {
      clearTimeout(timer);
      const lines = text.split("\n");
      const died = lines.find((l) => /^\[FAIL\]|^FAILED:|^Error:/.test(l)) ?? "";
      const waited = (lines.find((l) => /waiting for locator/.test(l)) ?? "").replace(/^\s*- /, "").slice(0, 110);
      resolve({ file, code, said: (died.slice(0, 70) + (waited ? " [" + waited + "]" : "")).trim() });
    });
  });
}

runCase(async () => {
  try { await fetch("http://127.0.0.1:5183", { signal: AbortSignal.timeout(10000) }); }
  catch { return cannotRun("the dev client on :5183 did not answer — never a finding"); }
  const standing = PROBES.filter((f) => fs.existsSync(APP + "/.verify/" + f));
  const results = await Promise.all(standing.map(runProbe));
  const failed = results.filter((r) => r.code !== 0);
  if (failed.length) return broken(failed.map((r) => r.file.replace(/\.mjs$/, "") + " exit " + r.code + ": " + r.said).join("; "));
  return held(standing.length + " of " + PROBES.length + " probes stand and each ran to its end with exit 0; " + (PROBES.length - standing.length) + " retired");
});
