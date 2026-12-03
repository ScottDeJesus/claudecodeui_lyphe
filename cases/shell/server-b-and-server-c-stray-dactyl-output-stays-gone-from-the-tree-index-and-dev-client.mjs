// protects: server/.b, server/.c
// writes: none
//
// Card "server/.b and server/.c are stray copies of a dactyl run's terminal output, committed by accident": the two
// files (4 and 2 lines, each a "✗ dactyl /kanban-intake.…" failure line) came in with 93913a6f5 and nothing reads them.
// The card deletes both. This case holds that they stay gone: server/ has no entry named .b or .c, git ls-files tracks
// neither, and a signed-in page at 1440x900 and 390x844 that fetches /server/.b and /server/.c from the dev client gets
// no answer carrying a dactyl failure line (Vite serves files under its root; once a file is gone it answers the app's
// own page instead). A BROKEN line names the file and where it was found. Nothing is written.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const STRAYS = ["server/.b", "server/.c"];
const LINE = "✗ dactyl /kanban-intake.";
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

runCase(async (t) => {
  const wrong = [];
  const said = [];
  const inServer = fs.readdirSync(path.join(REPO, "server"));
  for (const f of STRAYS) {
    if (inServer.includes(path.basename(f))) wrong.push(`${f}: still on disk (${fs.statSync(path.join(REPO, f)).size} bytes)`);
    const tracked = execFileSync("git", ["ls-files", "--", f], { cwd: REPO, encoding: "utf8" }).trim();
    if (tracked) wrong.push(`${f}: git ls-files still tracks it`);
  }
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    for (const f of STRAYS) {
      const got = await page.evaluate(async (p) => {
        const r = await fetch(p, { cache: "no-store" });
        return { status: r.status, body: await r.text() };
      }, "/" + f);
      if (got.body.includes(LINE)) wrong.push(`${f}: at ${size.name} the dev client answered /${f} ${got.status} with its dactyl line`);
      else said.push(`${size.name}: /${f} answered ${got.status} without the line`);
    }
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held(`neither server/.b nor server/.c is on disk or in git's index, and ${said.join("; ")}`);
});
