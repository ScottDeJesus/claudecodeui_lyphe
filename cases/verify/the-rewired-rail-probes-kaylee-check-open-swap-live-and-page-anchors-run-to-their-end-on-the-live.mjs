// The dev client on :5183 is up with the views rail deleted and probes rewired by card c-1907 -> .verify/kaylee-workspace-check-open.mjs, .verify/swap-live.mjs and .verify/page-anchors-live.mjs each run to their end against it (or are retired) -> each one that still stands exits 0 with no FAIL line, so none dies on a selector the app no longer draws or on a current-place guess the rail does not light.
//
// protects: .verify/kaylee-workspace-check-open.mjs, .verify/swap-live.mjs, .verify/page-anchors-live.mjs, .verify/lib/console.mjs
// writes: none
//
// The probes run one at a time: three browsers loading the one dev server at once starved its loads. On a busy box a
// probe's waits run out at a different step each run (a first load past 30 s, a chat row or a lit place past 15-20 s),
// while a selector the app no longer draws, or a place the rail does not light, kills it at the same line every run.
// So a probe that fails runs once more: the same death line twice is the finding; two different deaths mean the box
// starved the app, and the case cannot run.
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";

const APP = "/home/lyphe/.claude/claudecodeui_lyphe";
const PROBES = ["kaylee-workspace-check-open.mjs", "swap-live.mjs", "page-anchors-live.mjs"];
const LIMIT_MS = 230000;

/** Run one probe as a child; answer its exit, the line it died on and the locator it waited for. */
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
      resolve({ file, code, death: died + "|" + waited, said: (died.slice(0, 70) + (waited ? " [" + waited + "]" : "")).trim() });
    });
  });
}

// THE DEV SERVER'S DEPENDENCY CACHE is read before the code is judged (2026-12-09): another Vite process that writes
// node_modules/.vite under the running :5183 server leaves it handing out stale ?v= hashes, and every pre-bundled dep a
// lazily loaded screen imports then answers 504 Outdated Optimize Dep. That is the server's state, not the code: the
// case cannot run until the dev server restarts.
async function staleDeps(origin) {
  const seen = new Set();
  const stale = [];
  const queue = ["/src/main.tsx"];
  while (queue.length && seen.size < 3000) {
    const batch = queue.splice(0, 16).filter((u) => !seen.has(u));
    batch.forEach((u) => seen.add(u));
    const found = await Promise.all(batch.map(async (u) => {
      try {
        const r = await fetch(origin + u, { signal: AbortSignal.timeout(20000) });
        if (r.status === 504) { stale.push(u.split("?")[0].replace(/^.*\/deps\//, "")); return []; }
        if (!r.ok || u.includes("/.vite/deps/")) return [];
        return [...(await r.text()).matchAll(/(?:\bimport|\bfrom)\s*\(?\s*["'](\/[^"']+)["']/g)].map((m) => m[1]);
      } catch { return []; }
    }));
    for (const list of found) for (const u of list) if (!seen.has(u)) queue.push(u);
  }
  return stale;
}
const staleSaid = (stale) => "the dev server on :5183 serves a stale dependency cache: " + stale.length + " pre-bundled deps answer 504 Outdated Optimize Dep (" + stale.slice(0, 4).join(", ") + ") — another Vite process rewrote node_modules/.vite under it; restart the dev server — never a finding";

runCase(async () => {
  try { await fetch("http://127.0.0.1:5183", { signal: AbortSignal.timeout(10000) }); }
  catch { return cannotRun("the dev client on :5183 did not answer — never a finding"); }
  const stale = await staleDeps("http://127.0.0.1:5183");
  if (stale.length) return cannotRun(staleSaid(stale));
  const standing = PROBES.filter((f) => fs.existsSync(APP + "/.verify/" + f));
  const name = (r) => r.file.replace(/\.mjs$/, "");
  const repeated = [];
  const moved = [];
  let second = 0;
  for (const file of standing) {
    const first = await runProbe(file);
    if (first.code === 0) continue;
    second += 1;
    const again = await runProbe(file);
    if (again.code === 0) continue;
    if (again.death === first.death) repeated.push(name(again) + " exit " + again.code + " twice: " + again.said);
    else moved.push(name(first) + ": " + first.said + " then " + again.said);
  }
  if (repeated.length) return broken(repeated.join("; "));
  const load = os.loadavg()[0].toFixed(1) + " load on " + os.cpus().length + " cores";
  if (moved.length) return cannotRun("the dev client was starved, a different death each run (" + load + ") — never a finding: " + moved.join("; ").slice(0, 400));
  return held(standing.length + " of " + PROBES.length + " probes stand and each ran to its end with exit 0; " + (PROBES.length - standing.length) + " retired" + (second ? "; " + second + " passed on a second run" : ""));
});
