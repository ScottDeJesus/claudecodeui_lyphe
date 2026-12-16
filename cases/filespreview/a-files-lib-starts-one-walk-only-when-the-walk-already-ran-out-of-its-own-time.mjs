// protects: cases/lib/web_walk.mjs, cases/lib/files_phone_preview.mjs, cases/lib/files_names.mjs
// writes: none
//
// A Files-preview case whose walk answers a fault of kind walk (the walk passed its own timeout_ms) has already spent a whole walk limit
// (200 s for a file's geometry, 270 s for the four names). The case's budget is 300 s (cases.toml timeout_s), and the runner reads a case
// that outruns it as `timed out after 300 s`, which it never retries. So the Files libs must not start a second walk after that answer.
// One case per Files lib is copied into a scratch tree with the lib, run against a stub web-walk that answers the late fault at once and
// writes a line per walk it is asked for; the number of lines is read. Private TMPDIR, no app, nothing written outside the scratch tree.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { KIT, broken, held, runCase } from "../lib/case.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../..");
const PREFIX = "case-files-late-walk-";
const PLACES = {
  "files_phone_preview.mjs": "filespreview/a-file-pressed-in-files-brings-its-preview-on-screen-at-phone-and-desktop-widths.mjs",
  "files_names.mjs": "filespreview/the-files-listing-shows-each-file-name-whole-at-phone-and-desktop-widths.mjs",
};
const LATE = { ok: false, summary: "held: 0 of 2 variants ran every step", autocorrect: [], fault: { kind: "walk", why: "the walk passed its timeout_ms of 270000 ms; the variants still running were stopped" }, failed: [], variants: [], read: {} };
const STUB = [
  "#!/usr/bin/env node",
  'import fs from "node:fs";',
  'if (process.argv[2] === "run") {',
  '  fs.appendFileSync(process.env.WALK_RIG_COUNT, "walk\\n");',
  '  process.stdin.on("data", () => {});',
  '  process.stdin.on("end", () => process.stdout.write(process.env.WALK_RIG_ANSWER + "\\n"));',
  "}",
  "",
].join("\n");

function rewrite(dir, from, to) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) rewrite(p, from, to);
    else if (/\.(mjs|ts)$/.test(entry.name)) {
      const text = fs.readFileSync(p, "utf8");
      if (text.includes(from)) fs.writeFileSync(p, text.split(from).join(to));
    }
  }
}

function runOne(root, lib, place, n) {
  const tmp = path.join(root, "tmp", String(n));
  const count = path.join(root, "count" + n);
  fs.mkdirSync(tmp, { recursive: true });
  fs.writeFileSync(count, "");
  const env = { ...process.env, TMPDIR: tmp, CASES_KIT: KIT, WALK_RIG_COUNT: count, WALK_RIG_ANSWER: JSON.stringify(LATE) };
  return new Promise((resolve) => {
    execFile(process.execPath, [path.join(root, "cases", place)], { cwd: root, env, timeout: 200000, maxBuffer: 8 << 20 }, () => {
      resolve({ lib, walks: fs.readFileSync(count, "utf8").split("\n").filter(Boolean).length });
    });
  });
}

runCase(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX));
  try {
    const stub = path.join(root, "web-walk");
    fs.writeFileSync(stub, STUB, { mode: 0o755 });
    fs.cpSync(path.join(REPO, "cases", "lib"), path.join(root, "cases", "lib"), { recursive: true, filter: (src) => !src.includes("node_modules") });
    for (const place of Object.values(PLACES)) {
      fs.mkdirSync(path.join(root, "cases", path.dirname(place)), { recursive: true });
      fs.copyFileSync(path.join(REPO, "cases", place), path.join(root, "cases", place));
    }
    rewrite(path.join(root, "cases"), "/home/lyphe/.claude/scripts/web-walk", stub);
    for (const name of ["walk", "src", "node_modules", "package.json", ".env"]) {
      if (fs.existsSync(path.join(REPO, name))) fs.symlinkSync(path.join(REPO, name), path.join(root, name));
    }
    const got = await Promise.all(Object.entries(PLACES).map(([lib, place], n) => runOne(root, lib, place, n)));
    const many = got.filter((r) => r.walks !== 1);
    if (many.length) return broken("a walk that already ran out of its own time was walked again: " + many.map((r) => r.lib + " started " + r.walks + " walks").join(", ") + " (one is the most the case's 300 s budget holds)");
    return held("each Files lib started one walk for a walk-past-its-timeout answer");
  } finally {
    if (path.basename(root).startsWith(PREFIX)) fs.rmSync(root, { recursive: true, force: true });
  }
});