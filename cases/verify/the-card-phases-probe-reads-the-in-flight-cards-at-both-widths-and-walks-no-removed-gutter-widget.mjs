// The dev client on :5183 lands on /home, draws the lane's cards in the Roadmap view's In flight face, and has drawn no chat-gutter widget column since b3ea6b9a6 (2026-11-17) -> .verify/probe-dispatch-card-phases.mjs runs against it from a scratch copy (--url http://127.0.0.1:5183) and .verify/probe-runner-widget-list.mjs is read -> both card-phases passes (1440px, 390px) reach the In flight pane and read at least one [data-dispatcher-card], the run prints no failure about a gutter or Runner widget, and neither probe still selects [data-testid=gutter-widget].
//
// protects: .verify/probe-dispatch-card-phases.mjs, .verify/probe-runner-widget-list.mjs, .verify/lib/workspace-entry.mjs, .verify/lib/roadmap-page.mjs, .verify/lib/console.mjs, src/modules/roadmap/RoadmapTab.tsx
// writes: none
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const VERIFY = "/home/lyphe/.claude/claudecodeui_lyphe/.verify";
const PROBE_NAME = "probe-dispatch-card-phases.mjs";
const PLACE = ".verify/" + PROBE_NAME;
const WIDGET_LIST = "probe-runner-widget-list.mjs";
const UI = "http://127.0.0.1:5183";
const RUN_MS = 240000;
// The probe writes its artifact and shots beside itself: its copy runs in scratch, every other .verify entry linked in.
const OWN_OUTPUT = new Set([PROBE_NAME, "artifacts", "shots"]);
const PASSES = [{ name: "desktop", width: 1440 }, { name: "mobile", width: 390 }];
const REMOVED_WIDGET = /gutter-widget/;
const GUTTER_FAIL = /^\[FAIL\].*(gutter|Runner widget)/i;

function runProbe(file, cwd) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [file, "--url", UI], { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    const timer = setTimeout(() => child.kill("SIGKILL"), RUN_MS);
    child.on("close", (code, signal) => { clearTimeout(timer); resolve({ code, signal, out }); });
  });
}

const oneLine = (s) => String(s).replace(/\s+/g, " ").trim().slice(0, 200);

runCase(async (t) => {
  const failed = [];
  for (const file of [PROBE_NAME, WIDGET_LIST]) {
    const full = path.join(VERIFY, file);
    if (fs.existsSync(full) && REMOVED_WIDGET.test(fs.readFileSync(full, "utf8"))) failed.push(".verify/" + file + " still selects the removed [data-testid=gutter-widget]");
  }
  try { await fetch(UI, { signal: AbortSignal.timeout(10000) }); } catch { return cannotRun("the dev client on :5183 did not answer — never a finding"); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "case-card-phases-"));
  t.defer(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const entry of fs.readdirSync(VERIFY)) {
    if (!OWN_OUTPUT.has(entry)) fs.symlinkSync(path.join(VERIFY, entry), path.join(dir, entry));
  }
  const copy = path.join(dir, PROBE_NAME);
  fs.copyFileSync(path.join(VERIFY, PROBE_NAME), copy);
  const run = await runProbe(copy, dir);
  const lines = run.out.split("\n");
  const failOf = (name) => lines.find((l) => l.startsWith("[FAIL] " + UI + " " + name + ":"));
  const gutterFail = lines.find((l) => GUTTER_FAIL.test(l));
  if (gutterFail) failed.push(PLACE + " still walks the removed gutter — " + oneLine(gutterFail));
  let reads;
  try {
    reads = JSON.parse(fs.readFileSync(path.join(dir, "artifacts", "dispatch-card-phases.json"), "utf8"));
  } catch {
    failed.push(PLACE + ": ended with no reading (exit " + run.code + (run.signal ? ", " + run.signal : "") + ") — " + oneLine(lines.filter(Boolean).slice(-2).join(" | ")));
    return broken(failed.join("; "));
  }
  const counts = {};
  for (const pass of PASSES) {
    const read = (Array.isArray(reads) ? reads : []).find((r) => r?.appUrl === UI && r?.viewport?.width === pass.width);
    if (!read || !read.tab) { failed.push(PLACE + ": " + pass.width + "px pass never reached the In flight pane — " + oneLine(failOf(pass.name) ?? "no reading for this width")); continue; }
    counts[pass.width] = Array.isArray(read.tab.plans) ? read.tab.plans.length : 0;
  }
  const most = Object.keys(counts).length ? Math.max(...Object.values(counts)) : 0;
  if (failed.length === 0 && most === 0) return cannotRun("the pane was reached at every width but the lane drew no dispatch card — load or keep a plan and re-run");
  for (const w of Object.keys(counts)) if (counts[w] === 0 && most > 0) failed.push(PLACE + ": " + w + "px pass reached the pane and read no [data-dispatcher-card] while another width read " + most);
  if (failed.length) return broken(failed.join("; "));
  return held(PLACE + " read the In flight pane at 1440px (" + counts[1440] + " cards) and 390px (" + counts[390] + " cards), and no probe walks the removed gutter");
});
