// protects: redirect-package/bin.js, redirect-package/index.js, redirect-package/package.json, redirect-package/README.md
// writes: none
//
// Card "redirect-package/ is upstream's npm alias for @siteboon/claude-code-ui; nothing in this repo builds or
// publishes it": the folder (bin.js, index.js, package.json, README.md) only re-exports @cloudcli-ai/cloudcli under
// upstream's old npm name, came in with upstream merges (last 06e7ee9fb), and nothing builds, runs, imports or
// publishes it. The card deletes the whole folder. This case holds that it stays gone: the repo root has no
// redirect-package entry, git ls-files tracks nothing under it, no tracked file outside cases/ names it, and a
// signed-in page at 1440x900 and 390x844 that fetches /redirect-package/package.json, /index.js and /bin.js from the
// dev client gets no answer carrying the alias's lines (Vite serves files under its root; once they are gone it
// answers the app's own page instead). A BROKEN line names what was found and where. Nothing is written.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const DIR = "redirect-package";
const MARKS = ["This package has moved to @cloudcli-ai/cloudcli", "@siteboon/claude-code-ui", "dist-server/server/modules/cli/cli.js", "export * from '@cloudcli-ai/cloudcli'"];
const PATHS = ["/redirect-package/package.json", "/redirect-package/index.js", "/redirect-package/bin.js"];
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

function gitList(args) {
  try {
    return execFileSync("git", args, { cwd: REPO, encoding: "utf8" }).trim();
  } catch (e) {
    if (e.status === 1) return "";
    throw e;
  }
}

runCase(async (t) => {
  const wrong = [];
  const said = [];
  if (fs.readdirSync(REPO).includes(DIR)) wrong.push(`${DIR}/: the repo root still holds it (${fs.readdirSync(REPO + DIR).join(", ")})`);
  const tracked = gitList(["ls-files", "--", DIR]);
  if (tracked) wrong.push(`git ls-files still tracks ${tracked.split("\n").join(", ")}`);
  const naming = gitList(["grep", "-l", "redirect-package", "--", ".", ":!cases"]);
  if (naming) wrong.push(`tracked files still name redirect-package: ${naming.split("\n").slice(0, 5).join(", ")}`);
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const got = await page.evaluate(async (ps) => {
      const out = [];
      for (const p of ps) {
        const r = await fetch(p, { cache: "no-store" });
        out.push({ p, status: r.status, body: await r.text() });
      }
      return out;
    }, PATHS);
    for (const g of got) {
      const hit = MARKS.find((m) => g.body.includes(m));
      if (hit) wrong.push(`at ${size.name} the dev client answered ${g.p} ${g.status} carrying "${hit}"`);
    }
    said.push(`${size.name}: ${got.map((g) => g.p.split("/").pop() + " " + g.status).join(", ")} without the alias's lines`);
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held(`no redirect-package/ on disk, in git's index or named by a tracked file, and ${said.join("; ")}`);
});
