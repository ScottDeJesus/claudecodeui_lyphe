// protects: server/modules/dispatcher/dispatcher-ask.transport.ts, server/modules/dispatcher/dispatcher-offpeak.service.ts, server/modules/dispatcher/dispatcher.routes.ts, server/shared/spawn-helper/exec-file.ts
// writes: none
//
// Card b-157 c-2347: the dispatcher lane's runDispatcherCommand (the kanban note applier's 'card notes --json' and 'bug
// pending --json', 'ask', the card's tell/accept, the relay) and the offpeak clock forked the 700 MB server directly with
// node:child_process execFile; MAN-10530 says every frequent spawn goes through the spawn helper. This case holds that and
// the result shape the callers read: it writes a stand-in dispatcher (a bash script in its own scratch folder) that prints
// its parent pid, echoes its stdin and exits 3 with a stderr line (and for 'offpeak' records its parent pid and prints an
// OFFPEAK line). Each child's parent must be the helper, never this process; the words given as stdin arrive whole; a call
// with no stdin still ends (its stdin closed, not left open until the timeout); a missing binary answers exit null with a
// line and never throws; the offpeak clock reads the stand-in's moment. Then a signed-in page at 1440x900 and 390x844 asks
// the live GET /api/dispatcher/plans/offpeak and must get a numeric at. A BROKEN line names each thing found wrong. Nothing
// outside the case's scratch folder is written, and that folder is removed.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { runDispatcherCommand } from "../../server/modules/dispatcher/dispatcher-ask.transport.ts";
import { createOffpeakClock } from "../../server/modules/dispatcher/dispatcher-offpeak.service.ts";

const MOMENT = 4102444800;
const WORDS = "the operator's words, with a 'quote' and a $dollar";
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

runCase(async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "case-dispatcher-helper-"));
  t.defer(() => { if (dir.startsWith(path.join(os.tmpdir(), "case-dispatcher-helper-"))) fs.rmSync(dir, { recursive: true, force: true }); });
  const bin = path.join(dir, "dispatcher");
  const offpeakFile = path.join(dir, "offpeak-ppid");
  fs.writeFileSync(bin, [
    "#!/bin/bash",
    'if [ "$1" = offpeak ]; then echo "$PPID" > ' + JSON.stringify(offpeakFile) + '; echo "OFFPEAK at=' + MOMENT + ' utc=2100-01-01T00:00:00Z"; exit 0; fi',
    'echo "ppid=$PPID"',
    'words=$(cat)',
    'echo "stdin=[$words]"',
    'echo "refused on stderr" >&2',
    "exit 3",
    "",
  ].join("\n"), { mode: 0o755 });
  const deps = { bin, timeoutMs: 8000, env: process.env };
  const wrong: string[] = [];
  const ppidOf = (out: string) => Number((/ppid=(\d+)/.exec(out) || [])[1]);

  const told = await runDispatcherCommand(deps, ["tell", "--brief", "-"], WORDS);
  if (told.exit !== 3) wrong.push("with stdin the exit read " + told.exit + ", not 3");
  if (!told.stdout.includes("stdin=[" + WORDS + "]")) wrong.push("the stdin words did not arrive whole: " + JSON.stringify(told.stdout.slice(0, 120)));
  if (!told.stderr.includes("refused on stderr")) wrong.push("the stderr line did not come back: " + JSON.stringify(told.stderr.slice(0, 80)));
  const p1 = ppidOf(told.stdout);
  if (p1 === process.pid) wrong.push("dispatcher-ask.transport.ts: the child's parent is the calling process (pid " + p1 + "), forked directly, not through the spawn helper");
  else if (!p1) wrong.push("the stand-in printed no parent pid");

  const asked = await runDispatcherCommand(deps, ["ask", "some-plan"]);
  if (asked.exit !== 3) wrong.push("with no stdin the exit read " + asked.exit + " (null means its stdin was left open until the timeout)");
  if (!asked.stdout.includes("stdin=[]")) wrong.push("with no stdin the child read " + JSON.stringify(asked.stdout.slice(0, 80)));
  if (ppidOf(asked.stdout) === process.pid) wrong.push("with no stdin the child was forked directly by the calling process");

  let missing: any;
  try { missing = await runDispatcherCommand({ ...deps, bin: path.join(dir, "absent") }, ["ask", "x"]); }
  catch (e: any) { wrong.push("a missing binary threw: " + String(e?.message ?? e).slice(0, 100)); }
  if (missing && missing.exit !== null) wrong.push("a missing binary answered exit " + missing.exit + ", not null");
  if (missing && !missing.stderr.trim()) wrong.push("a missing binary answered with no line on stderr");

  const at = await createOffpeakClock({ bin, timeoutMs: 8000 })();
  if (at !== MOMENT) wrong.push("the offpeak clock read " + at + ", not the stand-in's " + MOMENT);
  const op = fs.existsSync(offpeakFile) ? Number(fs.readFileSync(offpeakFile, "utf8").trim()) : 0;
  if (op === process.pid) wrong.push("dispatcher-offpeak.service.ts: the offpeak child's parent is the calling process (pid " + op + "), forked directly");

  const said: string[] = [];
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const got = await page.evaluate(async () => {
      const token = window.localStorage.getItem("auth-token");
      const r = await fetch("/api/dispatcher/plans/offpeak", { headers: { Authorization: "Bearer " + token } });
      return { status: r.status, text: (await r.text()).slice(0, 200) };
    });
    let liveAt: unknown = undefined;
    try { liveAt = JSON.parse(got.text).at; } catch { /* named below */ }
    if (got.status !== 200 || typeof liveAt !== "number" || !(liveAt > 0)) wrong.push("at " + size.name + " GET /api/dispatcher/plans/offpeak answered " + got.status + " " + got.text.slice(0, 80));
    else said.push(size.name + " at=" + liveAt);
  }

  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held("children forked by the helper (parent " + p1 + ", offpeak " + op + ", case " + process.pid + "); stdin whole, closed when absent, exit 3 and stderr carried, missing binary exit null; route " + said.join(", "));
});
