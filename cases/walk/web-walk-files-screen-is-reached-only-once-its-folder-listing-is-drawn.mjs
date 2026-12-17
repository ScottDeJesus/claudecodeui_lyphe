// protects: walk/screens.toml, walk/app.mjs, src/modules/file-manager/DirectoryListing.tsx
// writes: none
//
// The files screen counts as reached only once the folder on screen is listed, so a shot of it shows the listing, not
// DirectoryListing's "Reading this folder…" spinner. The case slows every API answer by 2 s (a walk fake, answered by the
// browser, nothing sent or written), opens files at 1440x900 and 390x844, and counts the visible spinner with a custom step
// run straight after the open. A custom step does not wait for the page to settle, so the count is what the screen
// looked like when it was counted reached. Any count above 0 means the screen was counted reached on the folder strip
// alone. The 2 s delay keeps the whole open well inside the walk's limits on a loaded box. A 6 s delay over every API
// call once ran the open past the 45 s limit.
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { endCase, readWalk, webWalk } from "../lib/web_walk.mjs";

const PREFIX = "case-walk-files-listed-";
const SPINNER = "Reading this folder";
const COUNT = "(page) => page.evaluate((t) => [...document.querySelectorAll('section[aria-label=\"Folder contents\"] span')].filter((s) => s.textContent.includes(t) && s.getClientRects().length > 0).length, " + JSON.stringify(SPINNER) + ")";

function counts(read) {
  const v = read ? read.spinner : undefined;
  if (typeof v === "number") return [["every variant", v]];
  if (v && typeof v === "object") return Object.entries(v).map(([k, n]) => [k, Number(n)]);
  return [];
}

runCase(async () => {
  const out = mkdtempSync(path.join(os.tmpdir(), PREFIX));
  try {
    const walk = {
      app: "cloudcli",
      sizes: ["desktop", "phone"],
      timeout_ms: 200000,
      steps: [
        { open: "session" },
        { fake: "/api/**", answer: "delay", ms: 2000 },
        { open: "files" },
        { step: "spinner", run: COUNT },
      ],
    };
    const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), env: { WEB_WALK_OUT: out }, timeoutMs: 240000 });
    const bad = readWalk(ran, "the walk opening files under a 2 s API delay");
    if (bad) return endCase(bad);
    const seen = counts(ran.answer.read);

    if (!seen.length) return broken("the walk answered no count of the spinner: " + JSON.stringify(a.read || null).slice(0, 200));
    const showing = seen.filter(([, n]) => n > 0);
    if (showing.length) return broken("files was counted reached while its listing still read \"" + SPINNER + "…\" (" + showing.map(([k, n]) => k + ": " + n).join(", ") + ")");
    return held("files was reached only once its listing was drawn, at 1440x900 and 390x844, under a 2 s API delay");
  } finally {
    if (path.basename(out).startsWith(PREFIX)) rmSync(out, { recursive: true, force: true });
  }
});