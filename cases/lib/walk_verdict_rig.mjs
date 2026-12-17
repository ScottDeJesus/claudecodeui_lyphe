// walk_verdict_rig.mjs — what the cases about how a browser case reads a web-walk answer share (card c-2812).
//   readPlaces(modes) -> [{mode, id, word, saw}]   one entry per mode and per place
//   MARK, TIMEOUT                                  the words the stubbed failed step carries; the runner's waited-out pattern
// The places are the walk cases and the two Files-preview cases (one per Files lib: files_phone_preview.mjs, files_names.mjs).
// Each is copied, with the whole cases/lib, into a scratch tree whose web-walk and rcurl.sh are stubs answering one fixed
// answer (HOME points at the scratch tree too, for the cases that find web-walk under the home folder), and run there with its own
// temp folder. Nothing of the app is opened and nothing is written outside the scratch tree, removed at the end.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { KIT } from "./case.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../..");
const PREFIX = "case-walk-rig-";
const WIDTH = 10;
const SUBS = [["/home/lyphe/.claude/scripts/web-walk", "@WEB@"], ["/opt/eis-app/scripts/rcurl.sh", "@RCURL@"]];
// The settings case asks the live server one question before it walks (a precondition about the server, not about the walk's answer):
// the copy does not ask it, so the copy needs no server, no sign-in and no database.
const DROPPED_LINES = ['await api("/api/user/preferences");'];
export const MARK = "RIGMARK";
export const TIMEOUT = /Timeout \d+ms exceeded/;
export const PLACES = [
  "walk/web-walk-files-screen-is-reached-only-once-its-folder-listing-is-drawn.mjs",
  "walk/web-walk-opens-cloudcli-files-screen-at-phone-and-desktop.mjs",
  "walk/web-walk-opens-cloudcli-git-screen-at-phone-and-desktop.mjs",
  "walk/web-walk-git-screen-is-reached-only-once-the-git-state-is-read-never-on-its-reading-spinner.mjs",
  "walk/web-walk-file-preview-opens-the-registrys-default-sheet-past-column-cv-sample-at-phone-and-desktop.mjs",
  "walk/a-walk-that-opens-settings-then-another-place-reaches-it-at-phone-and-desktop.mjs",
  "walk/restorly-walk-job-section-entries-open-with-their-own-section-selected.mjs",
  "walk/restorly-walk-schedule-variant-entries-draw-something-the-plain-schedule-does-not.mjs",
  "filespreview/a-file-pressed-in-files-brings-its-preview-on-screen-at-phone-and-desktop-widths.mjs",
  "filespreview/the-files-listing-shows-each-file-name-whole-at-phone-and-desktop-widths.mjs",
];

const answer = (failed, fault) => ({ ok: false, summary: "held: 0 of 2 variants ran every step", autocorrect: [], fault: fault || null, failed, variants: [], read: {} });
const MODES = {
  reach: answer([{ variant: "desktop/light", step: 1, kind: "screen", why: "the screen files was not reached: locator.waitFor: Timeout 45000ms exceeded." }]),
  real: answer([{ variant: "desktop/light", step: 2, kind: "see", why: "the heading " + MARK + " was not found on the page" }]),
  "app-down": answer([], { kind: "app-down", why: "the app at http://localhost:5183 did not answer" }),
  "sign-in": answer([], { kind: "sign-in", why: "the app asked for a sign-in and the walk's account was refused" }),
  late: answer([], { kind: "walk", why: "the walk passed its timeout_ms of 200000 ms; the variants still running were stopped" }),
};

const STUB_WALK = [
  "#!/usr/bin/env node",
  "const args = process.argv.slice(2);",
  "const reply = () => {",
  "  if (args[0] === 'screens') process.stdout.write(\"files  the Files tab of a session's project (needs: session)\\ngit  the Git tab of a session's project (needs: session)\\n\");",
  "  else process.stdout.write((process.env.WALK_RIG_ANSWER || '{}') + '\\n');",
  "};",
  "if (args.includes('-')) { process.stdin.resume(); process.stdin.on('end', reply); } else reply();",
  "",
].join("\n");
const STUB_RCURL = "#!/bin/bash\necho '{\"jobs\":[{\"id\":\"aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee\"}]}'\n";

function rewrite(dir, subs) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) rewrite(p, subs);
    else if (/\.(mjs|ts)$/.test(entry.name)) {
      let text = fs.readFileSync(p, "utf8");
      const before = text;
      for (const [from, to] of subs) text = text.split(from).join(to);
      if (text !== before) fs.writeFileSync(p, text);
    }
  }
}

function build(root) {
  const stubs = path.join(root, "stubs");
  const webStub = path.join(stubs, "web-walk");
  const rcurlStub = path.join(stubs, "rcurl.sh");
  fs.mkdirSync(stubs, { recursive: true });
  fs.writeFileSync(webStub, STUB_WALK, { mode: 0o755 });
  fs.writeFileSync(rcurlStub, STUB_RCURL, { mode: 0o755 });
  fs.mkdirSync(path.join(root, "home", ".claude", "scripts"), { recursive: true });
  fs.symlinkSync(webStub, path.join(root, "home", ".claude", "scripts", "web-walk"));
  const subs = [["@WEB@", webStub], ["@RCURL@", rcurlStub]];
  const forward = SUBS.map(([from, token], i) => [from, subs[i][1]]);
  fs.cpSync(HERE, path.join(root, "cases", "lib"), { recursive: true, filter: (src) => !src.includes("node_modules") });
  for (const place of PLACES) {
    fs.mkdirSync(path.join(root, "cases", path.dirname(place)), { recursive: true });
    fs.copyFileSync(path.join(REPO, "cases", place), path.join(root, "cases", place));
  }
  rewrite(path.join(root, "cases"), [...forward, ...DROPPED_LINES.map((line) => [line, ""])]);
  for (const name of ["walk", "src", "node_modules", "package.json", ".env"]) {
    if (fs.existsSync(path.join(REPO, name))) fs.symlinkSync(path.join(REPO, name), path.join(root, name));
  }
}

function runCopy(root, place, mode, n) {
  const tmp = path.join(root, "tmp", String(n));
  fs.mkdirSync(tmp, { recursive: true });
  const env = { ...process.env, HOME: path.join(root, "home"), TMPDIR: tmp, CASES_KIT: KIT, WALK_RIG_ANSWER: JSON.stringify(MODES[mode]) };
  const id = path.basename(place, ".mjs");
  return new Promise((resolve) => {
    execFile(process.execPath, [path.join(root, "cases", place)], { cwd: root, env, timeout: 170000, maxBuffer: 8 << 20 }, (error, stdout, stderr) => {
      const last = String(stdout).trim().split("\n").filter(Boolean).pop() || "";
      const m = /^(HELD|BROKEN|CANNOT RUN):\s*(.*)$/.exec(last);
      if (m) return resolve({ mode, id, word: m[1], saw: m[2] });
      const err = String(stderr).trim().split("\n").filter(Boolean).pop() || (error ? error.message : "");
      resolve({ mode, id, word: "NO VERDICT", saw: "no verdict line (exit " + (error ? error.code : 0) + "): " + err.slice(0, 160) });
    });
  });
}

export async function readPlaces(modes) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX));
  try {
    build(root);
    const tasks = [];
    let n = 0;
    for (const mode of modes) for (const place of PLACES) tasks.push([place, mode, n++]);
    const results = [];
    let next = 0;
    const worker = async () => {
      while (next < tasks.length) {
        const [place, mode, i] = tasks[next++];
        results.push(await runCopy(root, place, mode, i));
      }
    };
    await Promise.all(Array.from({ length: Math.min(WIDTH, tasks.length) }, worker));
    return results;
  } finally {
    if (path.basename(root).startsWith(PREFIX)) fs.rmSync(root, { recursive: true, force: true });
  }
}

export const ids = (rows) => rows.map((r) => r.id.slice(0, 29)).join(", ");