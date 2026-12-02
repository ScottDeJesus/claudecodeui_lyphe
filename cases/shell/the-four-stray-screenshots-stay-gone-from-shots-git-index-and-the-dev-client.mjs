// protects: shots/resize-zoomed.png, shots/stick-dark-inline.png, shots/stick-dark-viewer.png, shots/zindex-prd-200.png
// writes: none
//
// Card "Four stray screenshots at shots/ root, swept into an unrelated commit; nothing names them": the four PNGs
// came in with b893d14ea ("feat: add notes, claude-activity reading, auto-install and dispatcher asks"), no verify
// script writes them (unlike shots/affected-areas-judgments-seen/), and nothing names them. The card deletes them.
// This case holds that they stay gone: shots/ holds none of them, git ls-files tracks none, no tracked file outside
// cases/ names any, and a signed-in page at 1440x900 and 390x844 that fetches /shots/<name> from the dev client gets
// no PNG back (Vite serves files under its root; once a file is gone it answers the app's own page instead).
// STRAY_SHOTS_REPO reads another tree for the disk, index and name checks (the fetch is always the live dev client).
// A BROKEN line names each screenshot and where it was found. Nothing is written.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = process.env.STRAY_SHOTS_REPO || fileURLToPath(new URL("../../", import.meta.url));
const STRAYS = ["resize-zoomed.png", "stick-dark-inline.png", "stick-dark-viewer.png", "zindex-prd-200.png"];
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

const git = (args) => {
  try {
    return execFileSync("git", args, { cwd: REPO, encoding: "utf8" }).trim();
  } catch (e) {
    if (e.status === 1) return ""; // git grep found nothing
    throw e;
  }
};

runCase(async (t) => {
  const wrong = [];
  const said = [];
  const dir = path.join(REPO, "shots");
  const onDisk = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  for (const f of STRAYS) {
    if (onDisk.includes(f)) wrong.push(`shots/${f}: still on disk (${fs.statSync(path.join(dir, f)).size} bytes)`);
    if (git(["ls-files", "--", "shots/" + f])) wrong.push(`shots/${f}: git ls-files still tracks it`);
    const stem = f.replace(/\.png$/, "");
    const naming = git(["grep", "-lI", "-F", stem, "--", ".", ":(exclude)cases/"]);
    if (naming) wrong.push(`shots/${f}: named by ${naming.split("\n").slice(0, 3).join(", ")}`);
  }
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const got = await page.evaluate(async (names) => {
      const out = [];
      for (const n of names) {
        const r = await fetch("/shots/" + n, { cache: "no-store" });
        const b = new Uint8Array(await r.arrayBuffer());
        const png = b.length > 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
        out.push({ n, status: r.status, png, type: r.headers.get("content-type") || "" });
      }
      return out;
    }, STRAYS);
    for (const g of got) {
      if (g.png) wrong.push(`shots/${g.n}: at ${size.name} the dev client answered ${g.status} with PNG bytes`);
    }
    said.push(`${size.name}: ${got.map((g) => g.status + " " + (g.type.split(";")[0] || "none")).join(", ")}, no PNG`);
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held(`none of the four stray screenshots is in shots/, git's index or any tracked file, and ${said.join("; ")}`);
});
