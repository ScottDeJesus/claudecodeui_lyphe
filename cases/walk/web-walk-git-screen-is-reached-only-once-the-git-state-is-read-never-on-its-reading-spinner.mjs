// protects: walk/app.mjs, walk/screens.toml, src/modules/git-panel/GitPanel.tsx
// writes: none
//
// CloudCLI's git screen is reached once the Git panel has read its state (card c-2761): GitPanel draws its Source control
// section in every state, the loading spinner "Reading this project's git state" included, so a wait on that section alone
// lets a shot or check picture the spinner. A walk that opens git at 1440x900 and 390x844 and, in the very next step, finds
// that spinner on the page fails that variant; the case holds when no variant finds it. The walk sends no chat turn and
// writes nothing; every picture and report goes under this case's scratch folder, removed at the end.
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { webWalk } from "../lib/web_walk.mjs";

const PREFIX = "case-walk-git-spinner-";
const SPINNER = "Reading this project's git state";
const lastLine = (s) => (String(s || "").trim().split("\n").filter(Boolean).pop() || "").slice(0, 300);
const LOOK = "async ({ page }) => { const n = await page.getByText(" + JSON.stringify(SPINNER) + ").count(); if (n) throw new Error('the Git tab counted as reached while it still showed ' + " + JSON.stringify(SPINNER) + "); }";

runCase(async () => {
  const out = mkdtempSync(path.join(os.tmpdir(), PREFIX));
  try {
    const walk = { app: "cloudcli", sizes: ["desktop", "phone"], timeout_ms: 200000, steps: [{ open: "git" }, { step: "no-spinner-at-landing", run: LOOK }] };
    const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), env: { WEB_WALK_OUT: out }, timeoutMs: 240000 });
    if (ran.error) return broken("web-walk run did not end: " + ran.error.message);
    const a = ran.answer;
    if (!a) return broken("web-walk run answered no JSON (exit " + ran.status + "): " + lastLine(ran.stderr || ran.stdout));
    if (a.fault === "app-down" || a.fault === "sign-in") return cannotRun("the dev app could not be opened: " + String(a.summary || a.fault).slice(0, 240));
    const failed = Array.isArray(a.failed) ? a.failed : [];
    const spun = failed.filter((f) => /still showed/.test(String(f.why || "")));
    if (spun.length) return broken("walk/app.mjs git-tab reaches the screen on the spinner in " + spun.map((f) => f.variant).join(", ") + ": " + String(spun[0].why).slice(0, 160));
    if (!a.ok || failed.length) return broken("the walk opening git failed otherwise: " + (failed[0] ? failed[0].variant + " step " + failed[0].step + ": " + String(failed[0].why || "").slice(0, 200) : String(a.summary || "").slice(0, 300)));
    return held("git opened at 1440x900 and 390x844 and no variant still showed the reading spinner: " + String(a.summary || "").slice(0, 160));
  } finally {
    if (path.basename(out).startsWith(PREFIX)) rmSync(out, { recursive: true, force: true });
  }
});
