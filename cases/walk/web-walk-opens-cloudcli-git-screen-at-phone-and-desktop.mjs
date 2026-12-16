// protects: walk/screens.toml, walk/app.mjs, /home/lyphe/.claude/hooks/web_walk/apps.toml, src/modules/git-panel/
// writes: none
//
// CloudCLI's walk dictionary opens the Git tab of a session's project by name (card c-2761). web-walk screens cloudcli lists
// git with its session need, and a walk that opens git at 1440x900 and 390x844 (the registry's default probe session)
// answers ok with no failed variant, each variant having seen the screen's landmark (the Source control section). The walk
// sends no chat turn and writes nothing; every picture and report goes under this case's scratch folder, removed at the end.
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { webWalk } from "../lib/web_walk.mjs";

const SCREEN = "git";
const PREFIX = "case-walk-git-screen-";
const lastLine = (s) => (String(s || "").trim().split("\n").filter(Boolean).pop() || "").slice(0, 300);

function judge(ran) {
  if (ran.error) return broken("web-walk run did not end: " + ran.error.message);
  const a = ran.answer;
  if (!a) return broken("web-walk run answered no JSON (exit " + ran.status + "): " + lastLine(ran.stderr || ran.stdout));
  if (a.fault === "app-down" || a.fault === "sign-in") return cannotRun("the dev app could not be opened: " + String(a.summary || a.fault).slice(0, 240));
  const failed = Array.isArray(a.failed) ? a.failed : [];
  if (!a.ok || failed.length) {
    const first = failed[0] ? failed[0].variant + " step " + failed[0].step + ": " + String(failed[0].why || "").slice(0, 200) : "";
    return broken("the walk opening " + SCREEN + " failed: " + (first || String(a.summary || "").slice(0, 300)));
  }
  return null;
}

runCase(async () => {
  const out = mkdtempSync(path.join(os.tmpdir(), PREFIX));
  try {
    const env = { WEB_WALK_OUT: out };
    const listed = await webWalk(["screens", "cloudcli"], { env, timeoutMs: 30000 });
    if (listed.error) return cannotRun("web-walk screens cloudcli did not end: " + listed.error.message);
    const entry = listed.stdout.split("\n").find((l) => l.trim().split(/\s+/)[0] === SCREEN);
    if (!entry) return broken("web-walk screens cloudcli lists no " + SCREEN + " screen (exit " + listed.status + ")");
    if (!/\bsession\b/.test(entry)) return broken(SCREEN + " is listed without its session need: " + entry.trim().slice(0, 200));
    const walk = { app: "cloudcli", sizes: ["desktop", "phone"], timeout_ms: 200000, steps: [{ open: SCREEN }, { shot: SCREEN }] };
    const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), env, timeoutMs: 240000 });
    const bad = judge(ran);
    if (bad) return bad;
    return held(SCREEN + " is listed (" + entry.trim().slice(0, 120) + ") and opened at 1440x900 and 390x844: " + String(ran.answer.summary || "").slice(0, 160));
  } finally {
    if (path.basename(out).startsWith(PREFIX)) rmSync(out, { recursive: true, force: true });
  }
});