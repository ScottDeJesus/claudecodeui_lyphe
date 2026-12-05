// protects: faces/kaylee-portrait-base.jpg, faces/kaylee-portrait-office.jpg, .gitignore, server/modules/companion/face/face-avatars.ts
// writes: none
//
// Card c-2001 "faces/kaylee-portrait-*.jpg are committed copies of the seed photos the server reads from
// ~/.claude/state/images/kaylee": the two JPEGs came in with the Quiet-Checkpoint commit d3f061cd7 and nothing reads them;
// face-avatars.ts seeds the Dark hair ('original') and Brown hair ('office') looks from the home folder. The card git-rms both
// and adds a faces/ line to .gitignore. This case holds that: git ls-files tracks neither, git check-ignore takes both (so a
// checkpoint cannot sweep them back), face-avatars.ts still names the home folder and both file names, both runtime seeds
// are still JPEGs on disk, and a signed-in page at 1440x900 and 390x844 that fetches /faces/<each> from the dev client gets
// no JPEG back (Vite serves files under its root; once a file is gone it answers the app's own page instead).
// A BROKEN line names each file and where it was found. Nothing is written.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const FILES = ["kaylee-portrait-base.jpg", "kaylee-portrait-office.jpg"];
const SEEDS = path.join(os.homedir(), ".claude", "state", "images", "kaylee");
const AVATARS = "server/modules/companion/face/face-avatars.ts";
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

const git = (args) => spawnSync("git", args, { cwd: REPO, encoding: "utf8", timeout: 30000 });
const isJpeg = (file) => {
  const fd = fs.openSync(file, "r");
  try { const b = Buffer.alloc(3); fs.readSync(fd, b, 0, 3, 0); return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff; } finally { fs.closeSync(fd); }
};

runCase(async (t) => {
  const wrong = [];
  const said = [];
  for (const f of FILES) {
    const rel = "faces/" + f;
    const ls = git(["ls-files", "--", rel]);
    if (ls.status !== 0) return cannotRun("git ls-files exited " + ls.status + " — " + (ls.stderr || "").trim());
    if (ls.stdout.trim()) wrong.push(rel + ": git ls-files still tracks it");
    const ig = git(["check-ignore", "-q", "--no-index", "--", rel]);
    if (ig.status === 1) wrong.push(rel + ": git check-ignore does not take it, so a checkpoint commit can add it again");
    else if (ig.status !== 0) return cannotRun("git check-ignore exited " + ig.status + " — " + (ig.stderr || "").trim());
    const seed = path.join(SEEDS, f);
    if (!fs.existsSync(seed)) wrong.push(seed + ": the runtime seed is gone");
    else if (!isJpeg(seed)) wrong.push(seed + ": the runtime seed is not a JPEG");
  }
  const src = fs.readFileSync(path.join(REPO, AVATARS), "utf8");
  if (!/'images',\s*'kaylee'/.test(src)) wrong.push(AVATARS + " no longer seeds from ~/.claude/state/images/kaylee");
  for (const f of FILES) if (!src.includes("'" + f + "'")) wrong.push(AVATARS + " no longer names " + f + " as a seed");
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    for (const f of FILES) {
      const got = await page.evaluate(async (p) => {
        const r = await fetch(p, { cache: "no-store" });
        const b = new Uint8Array(await r.arrayBuffer());
        return { status: r.status, type: r.headers.get("content-type") || "", jpeg: b.length > 2 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff, bytes: b.length };
      }, "/faces/" + f);
      if (got.jpeg) wrong.push("faces/" + f + ": at " + size.name + " the dev client answered " + got.status + " with a " + got.bytes + "-byte JPEG");
      else said.push(size.name + " /faces/" + f + " " + got.status + " " + got.type.split(";")[0]);
    }
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("neither portrait tracked, both ignored, both seeds JPEGs in " + SEEDS + " and named by " + AVATARS + "; " + said.join("; "));
});
