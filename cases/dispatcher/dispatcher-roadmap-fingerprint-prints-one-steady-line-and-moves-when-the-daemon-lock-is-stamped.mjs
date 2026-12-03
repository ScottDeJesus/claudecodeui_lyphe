// protects: /home/lyphe/.claude/hooks/dispatcher/cmd/roadmap_fingerprint.py, /home/lyphe/.claude/hooks/dispatcher/cmd/_verb_index.py, /home/lyphe/.claude/hooks/dispatcher/cmd/board_version.py
// writes: none
//
// Card b-157-c-1880: CloudCLI's roadmap gate asks 'dispatcher roadmap-fingerprint' before it re-runs 'roadmap show --json'
// and re-reads only when the line moved. The line is board_version, the daemon.lock and wake.sock stamps and each walking
// phase's chain_id, chain.json mtime and walker liveness. On a scratch DISPATCHER_HOME the verb, run twice with nothing
// changed, must exit 0 and print one identical non-empty line; daemon.lock's mtime stamped five seconds forward must change
// the line. The signed-in app is opened at 1440x900 and 390x844 and must draw its frame at each. Nothing of the operator's
// is read or written.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { withPage } from "../lib/app.mjs";
import { scratchDir } from "../lib/scratch.mjs";
import { DISPATCHER } from "../lib/bug_house.mjs";

const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];

runCase(async (t) => {
  const scratch = await scratchDir(t, "roadmap-fp");
  const home = path.join(scratch, "dispatcher");
  fs.mkdirSync(home, { recursive: true });
  const lock = path.join(home, "daemon.lock");
  fs.writeFileSync(lock, "");
  const env = { HOME: process.env.HOME || "", PATH: process.env.PATH || "", DISPATCHER_HOME: home };
  const run = () => {
    const r = spawnSync(DISPATCHER, ["roadmap-fingerprint"], { env, cwd: scratch, encoding: "utf8", timeout: 30000 });
    return { code: r.status, out: String(r.stdout || ""), err: String(r.stderr || r.error?.message || "") };
  };
  const said = (r) => "exit " + r.code + ": " + ((r.out + r.err).trim().replace(/\s+/g, " ").slice(0, 200) || "(nothing printed)");
  const wrong = [];
  const a = run();
  const b = run();
  const lines = (r) => r.out.split("\n").filter((l) => l.trim());
  if (a.code !== 0) wrong.push("dispatcher roadmap-fingerprint failed — " + said(a));
  else {
    if (lines(a).length !== 1) wrong.push("the verb printed " + lines(a).length + " lines, not one — " + said(a));
    if (b.code !== 0 || b.out !== a.out) wrong.push("two runs with nothing changed differ — " + JSON.stringify(a.out.slice(0, 120)) + " then " + said(b));
    const stamp = new Date(Date.now() + 5000);
    fs.utimesSync(lock, stamp, stamp);
    const c = run();
    if (c.code !== 0) wrong.push("after daemon.lock was stamped the verb failed — " + said(c));
    else if (c.out === a.out) wrong.push("daemon.lock stamped five seconds forward left the line unchanged: " + JSON.stringify(a.out.trim().slice(0, 160)));
  }
  const page = await withPage(t, { viewport: SIZES[0] });
  for (const viewport of SIZES) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(400);
    const drawn = await page.evaluate(() => (document.querySelector("#root")?.childElementCount || 0) + ":" + document.body.innerText.trim().length);
    const [kids, text] = drawn.split(":").map(Number);
    if (!kids || !text) wrong.push("at " + viewport.width + "x" + viewport.height + " the signed-in app draws no frame (" + drawn + ")");
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held("roadmap-fingerprint printed one steady line twice and a new one after daemon.lock was stamped; the app draws at 1440x900 and 390x844");
});
