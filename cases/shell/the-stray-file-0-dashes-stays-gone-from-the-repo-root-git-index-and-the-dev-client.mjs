// protects: 0---
// writes: none
//
// Card "Stray 32-byte file '0---' at the repo root, committed by accident": 0--- (32 bytes, one line
// "---first/last rows with unknown", the output of a mistyped redirect) came in with b79731fd4 and nothing reads it.
// The card deletes it. This case holds that it stays gone: the repo root has no entry named 0---, git ls-files tracks
// none, and a signed-in page at 1440x900 and 390x844 that fetches /0--- from the dev client gets no answer carrying the
// file's line (Vite serves files under its root; once the file is gone it answers the app's own page instead).
// A BROKEN line names 0--- and where it was found. Nothing is written.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const STRAY = "0---";
const LINE = "---first/last rows with unknown";
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

runCase(async (t) => {
  const wrong = [];
  const said = [];
  if (fs.readdirSync(REPO).includes(STRAY)) wrong.push(`${STRAY}: the repo root still holds it (${fs.statSync(path.join(REPO, STRAY)).size} bytes)`);
  const tracked = execFileSync("git", ["ls-files", "--", STRAY], { cwd: REPO, encoding: "utf8" }).trim();
  if (tracked) wrong.push(`${STRAY}: git ls-files still tracks it`);
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const got = await page.evaluate(async (p) => {
      const r = await fetch(p, { cache: "no-store" });
      return { status: r.status, body: await r.text() };
    }, "/" + STRAY);
    if (got.body.includes(LINE)) wrong.push(`${STRAY}: at ${size.name} the dev client answered /${STRAY} ${got.status} with the stray file's line`);
    said.push(`${size.name}: /${STRAY} answered ${got.status} without the line`);
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held(`no ${STRAY} in the repo root or git's index, and ${said.join("; ")}`);
});
