// openConsole() is called with an appUrl no server answers (http://127.0.0.1:9/), so a step after chromium.launch throws -> the call rejects -> by the time it rejects, the Chromium it launched is closed and no browser process is left as a child of the calling node process, so that process can exit; the rejection carries the step's own error.
//
// protects: .verify/lib/console.mjs
// writes: none
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { execFileSync } from "node:child_process";
import pw from "/opt/shadow-connector/node_modules/playwright/index.js";

const KIT = "/home/lyphe/.claude/claudecodeui_lyphe/.verify/lib/console.mjs";
const DEAD_URL = "http://127.0.0.1:9/"; // the discard port: nothing listens, so page.goto (a step after launch) throws
const LIMIT_MS = 60000;
const GRACE_MS = 3000;

/** This process's own children whose command is a Chromium: [{pid, args}]. */
function chromiumChildren() {
  let text = "";
  try { text = execFileSync("ps", ["-o", "pid=,args=", "--ppid", String(process.pid)], { encoding: "utf8" }); } catch { return []; }
  return text.split("\n").map((l) => l.trim()).filter(Boolean)
    .map((l) => ({ pid: l.split(/\s+/)[0], args: l.slice(l.indexOf(" ") + 1) }))
    .filter((c) => /^[1-9][0-9]*$/.test(c.pid) && /chrom|headless_shell/i.test(c.args));
}

runCase(async (t) => {
  // Every browser launched in this process is caught, so the case can close what openConsole left open.
  const launched = [];
  const original = pw.chromium.launch.bind(pw.chromium);
  pw.chromium.launch = async (...args) => { const b = await original(...args); launched.push(b); return b; };
  t.defer(async () => {
    for (const b of launched) await b.close().catch(() => {});
    for (const c of chromiumChildren()) { try { process.kill(Number(c.pid), "SIGKILL"); } catch { /* already gone */ } }
  });
  const before = chromiumChildren().length;
  const m = await import(KIT);
  let timer;
  const r = await Promise.race([
    m.openConsole({ appUrl: DEAD_URL, project: false }).then((h) => ({ resolved: h }), (e) => ({ error: e })),
    new Promise((res) => { timer = setTimeout(() => res({ hung: true }), LIMIT_MS); }),
  ]);
  clearTimeout(timer);
  if (r.resolved) { launched.push(r.resolved.browser); return cannotRun("openConsole resolved against " + DEAD_URL + " — no step threw, so the teardown was not exercised"); }
  if (r.hung) return broken(".verify/lib/console.mjs: openConsole against " + DEAD_URL + " neither resolved nor rejected in " + LIMIT_MS / 1000 + " s");
  await new Promise((res) => setTimeout(res, GRACE_MS));
  const said = String(r.error && r.error.message).split("\n")[0].slice(0, 160);
  const left = chromiumChildren().length - before;
  const open = launched.filter((b) => b.isConnected()).length;
  if (left > 0 || open > 0) return broken(".verify/lib/console.mjs: openConsole threw after chromium.launch (" + said + ") and left its browser open — " + open + " connected browser(s), " + left + " Chromium child process(es) of this node process " + GRACE_MS / 1000 + " s later, so the caller never exits");
  if (!/ERR_CONNECTION_REFUSED|127\.0\.0\.1:9/.test(said)) return broken(".verify/lib/console.mjs: openConsole closed its browser but rejected with " + JSON.stringify(said) + ", not the failed step's own error");
  return held("openConsole threw after launch (" + said + ") and had already closed its browser: no Chromium child left");
});
