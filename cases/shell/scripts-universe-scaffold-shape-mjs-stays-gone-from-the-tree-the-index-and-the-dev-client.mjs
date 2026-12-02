// protects: scripts/universe-scaffold-shape.mjs
// writes: none
//
// Card "scripts/universe-scaffold-shape.mjs is a gate tool of the archived project-universe plan; nothing uses it now":
// the script (94 lines, 1f636da39) printed one line per JSX element so a project-universe phase could prove it changed
// no markup; its only callers were that plan's own checks, and the plan is archived. The card deletes it. This case
// holds that it stays gone: no file at scripts/universe-scaffold-shape.mjs, git ls-files tracks none, no tracked file
// outside cases/ names universe-scaffold-shape (the archived plan lives outside this repo), and a signed-in page at
// 1440x900 and 390x844 that fetches /scripts/universe-scaffold-shape.mjs from the dev client gets no answer carrying the
// script's text (Vite serves files under its root; once the file is gone it answers the app's own page instead).
// A BROKEN line names where the script was found. Nothing is written.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const FILE = "scripts/universe-scaffold-shape.mjs";
const WORD = "universe-scaffold-shape";
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

function namers() {
  try {
    return execFileSync("git", ["grep", "-l", "-F", WORD, "--", ".", ":!cases/"], { cwd: REPO, encoding: "utf8" })
      .split("\n").filter(Boolean);
  } catch (error) {
    if (error.status === 1) return []; // git grep: no match
    throw error;
  }
}

runCase(async (t) => {
  const wrong = [];
  const said = [];
  if (fs.existsSync(path.join(REPO, FILE))) wrong.push(`${FILE}: the tree still holds it (${fs.statSync(path.join(REPO, FILE)).size} bytes)`);
  const tracked = execFileSync("git", ["ls-files", "--", FILE], { cwd: REPO, encoding: "utf8" }).trim();
  if (tracked) wrong.push(`${FILE}: git ls-files still tracks it`);
  const named = namers();
  if (named.length) wrong.push(`tracked files outside cases/ still name ${WORD}: ${named.join(", ")}`);
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const got = await page.evaluate(async (p) => {
      const r = await fetch(p, { cache: "no-store" });
      return { status: r.status, body: await r.text() };
    }, "/" + FILE);
    if (got.body.includes(WORD)) wrong.push(`at ${size.name} the dev client answered /${FILE} ${got.status} with the script's text`);
    else said.push(`${size.name}: /${FILE} answered ${got.status} without it`);
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held(`no ${FILE} in the tree or git's index, no tracked file outside cases/ names ${WORD}, and ${said.join("; ")}`);
});
