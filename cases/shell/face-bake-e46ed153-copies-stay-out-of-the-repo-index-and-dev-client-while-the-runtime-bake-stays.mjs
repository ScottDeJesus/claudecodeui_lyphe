// protects: faces/store/cc2f923d4798/e46ed153/contact.webp, faces/store/cc2f923d4798/e46ed153/manifest.json, faces/store/cc2f923d4798/e46ed153/sheet-256-0.webp, faces/store/cc2f923d4798/e46ed153/sheet-256-1.webp, faces/store/cc2f923d4798/e46ed153/sheet-256-2.webp, faces/store/cc2f923d4798/e46ed153/sheet-448-0.webp, faces/store/cc2f923d4798/e46ed153/sheet-448-1.webp, faces/store/cc2f923d4798/e46ed153/sheet-448-2.webp, .gitignore, server/modules/companion/face/face-root.ts
// writes: none
//
// Card c-2003 "faces/store/cc2f923d4798/e46ed153/ is a committed copy of the runtime face bake in ~/.cloudcli/companion-faces;
// nothing reads it": the eight files came in with the Quiet-Checkpoint commit d3f061cd7 and the server reads only
// facesRoot() (COMPANION_FACES_DIR, else ~/.cloudcli/companion-faces). The card git-rms the eight; the /faces/ line c-2002 put in
// .gitignore keeps them out. This case holds that: git ls-files tracks none of them, git check-ignore takes each (so a checkpoint cannot sweep
// them back), face-root.ts still names ~/.cloudcli/companion-faces, each runtime twin is still on disk (manifest.json parses as
// JSON, the rest are WebP), and a signed-in page at 1440x900 and 390x844 that fetches /faces/store/cc2f923d4798/e46ed153/<each>
// from the dev client never gets the runtime twin's bytes back (Vite serves files under its root; once a file is gone from
// disk it answers the app's own page). A BROKEN line names each file and where it was found. Nothing is written.

import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const DIR = "faces/store/cc2f923d4798/e46ed153";
const FILES = ["contact.webp", "manifest.json", "sheet-256-0.webp", "sheet-256-1.webp", "sheet-256-2.webp", "sheet-448-0.webp", "sheet-448-1.webp", "sheet-448-2.webp"];
const RUNTIME = path.join(path.resolve(process.env.COMPANION_FACES_DIR || path.join(os.homedir(), ".cloudcli", "companion-faces")), "cc2f923d4798", "e46ed153");
const FACE_ROOT = "server/modules/companion/face/face-root.ts";
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

const git = (args) => spawnSync("git", args, { cwd: REPO, encoding: "utf8", timeout: 30000 });
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const isWebp = (b) => b.length > 11 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP";

runCase(async (t) => {
  const wrong = [];
  const said = [];
  const twin = {};
  for (const f of FILES) {
    const rel = DIR + "/" + f;
    const ls = git(["ls-files", "--", rel]);
    if (ls.status !== 0) return cannotRun("git ls-files exited " + ls.status + " — " + (ls.stderr || "").trim());
    if (ls.stdout.trim()) wrong.push(rel + ": git ls-files still tracks it");
    const ig = git(["check-ignore", "-q", "--no-index", "--", rel]);
    if (ig.status === 1) wrong.push(rel + ": git check-ignore does not take it, so a checkpoint commit can add it again");
    else if (ig.status !== 0) return cannotRun("git check-ignore exited " + ig.status + " — " + (ig.stderr || "").trim());
    const run = path.join(RUNTIME, f);
    if (!fs.existsSync(run)) { wrong.push(run + ": the runtime twin is gone"); continue; }
    const b = fs.readFileSync(run);
    twin[f] = sha(b);
    if (f.endsWith(".json")) { try { JSON.parse(b.toString("utf8")); } catch { wrong.push(run + ": the runtime manifest no longer parses as JSON"); } }
    else if (!isWebp(b)) wrong.push(run + ": the runtime twin is not a WebP");
  }
  const root = fs.readFileSync(path.join(REPO, FACE_ROOT), "utf8");
  if (!/'\.cloudcli',\s*'companion-faces'/.test(root)) wrong.push(FACE_ROOT + " no longer resolves faces under ~/.cloudcli/companion-faces");
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    for (const f of FILES) {
      const got = await page.evaluate(async (p) => {
        const r = await fetch(p, { cache: "no-store" });
        const b = await r.arrayBuffer();
        const h = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", b))).map((x) => x.toString(16).padStart(2, "0")).join("");
        return { status: r.status, type: r.headers.get("content-type") || "", sha: h, bytes: b.byteLength };
      }, "/" + DIR + "/" + f);
      if (twin[f] && got.sha === twin[f]) wrong.push(DIR + "/" + f + ": at " + size.name + " the dev client answered " + got.status + " with the runtime twin's " + got.bytes + " bytes");
      else said.push(size.name + " " + f + " " + got.status + " " + got.type.split(";")[0]);
    }
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("none of the 8 tracked, all ignored, runtime twins whole in " + RUNTIME + " under " + FACE_ROOT + "'s root; " + said.join("; "));
});
