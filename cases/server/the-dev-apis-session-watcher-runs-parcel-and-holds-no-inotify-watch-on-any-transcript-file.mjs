// protects: server/modules/providers/services/sessions-watcher.service.ts, package.json
// writes: none
//
// Card b-157 c-2428: the session watcher moved from chokidar (which puts an fs.watch on every transcript file and re-lists
// and lstats a whole directory on every append in it) to @parcel/watcher (directory watches only, batched events, no
// rescan). Judged on the running dev API, read only: the process listening on :3011 has @parcel/watcher's native module
// mapped (/proc/<pid>/maps), holds no inotify watch whose inode is a .jsonl transcript under ~/.claude/projects
// (/proc/<pid>/fdinfo), sessions-watcher.service.ts imports @parcel/watcher and not chokidar, and the app still draws at
// 1440x900 and 390x844 against that server.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { webWalk } from "../lib/web_walk.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SERVICE = path.join(REPO, "server/modules/providers/services/sessions-watcher.service.ts");
const PROJECTS = path.join(os.homedir(), ".claude", "projects");
const SIZES = [[1440, 900], [390, 844]];
const SKIP_DIRS = new Set(["node_modules", ".git", "tool-results"]);

const look = `async ({page}) => { return page.evaluate(() => ({ probe: 'parcel-watcher-page', w: innerWidth, h: innerHeight,
  ready: document.readyState, text: document.body.innerText.trim().length, root: (document.getElementById('root') || document.body).children.length })); }`;

function readings(stdout) {
  const found = [];
  const walkIn = (v) => { if (v === null || typeof v !== "object") return; if (v.probe === "parcel-watcher-page") { found.push(v); return; } for (const inner of Object.values(v)) walkIn(inner); };
  for (const line of String(stdout).split("\n")) { try { walkIn(JSON.parse(line)); } catch { continue; } }
  return found;
}

/** Inode numbers (hex, as fdinfo prints them) of every .jsonl file under the projects root, to depth 6. */
function transcriptInodes() {
  const inodes = new Set();
  const walk = (dir, depth) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (depth < 6 && !SKIP_DIRS.has(e.name)) walk(p, depth + 1); }
      else if (e.isFile() && e.name.endsWith(".jsonl")) { try { inodes.add(fs.lstatSync(p).ino.toString(16)); } catch { /* gone meanwhile */ } }
    }
  };
  walk(PROJECTS, 0);
  return inodes;
}

/** Every inotify watch's inode (hex) the process holds. */
function watchedInodes(pid) {
  const out = [];
  const dir = "/proc/" + pid + "/fdinfo";
  for (const fd of fs.readdirSync(dir)) {
    let text = "";
    try { text = fs.readFileSync(dir + "/" + fd, "utf8"); } catch { continue; }
    for (const line of text.split("\n")) {
      const m = /^inotify wd:\S+ ino:([0-9a-f]+) /.exec(line);
      if (m) out.push(m[1]);
    }
  }
  return out;
}

runCase(async () => {
  const ss = spawnSync("ss", ["-ltnpH", "sport = :3011"], { encoding: "utf8" });
  const pids = [...new Set([...String(ss.stdout).matchAll(/pid=(\d+)/g)].map((m) => Number(m[1])))];
  if (pids.length !== 1) return cannotRun("ss names " + pids.length + " processes listening on :3011: " + String(ss.stdout || ss.stderr).trim().slice(0, 200));
  const pid = pids[0];
  const wrong = [];

  const maps = fs.readFileSync("/proc/" + pid + "/maps", "utf8");
  const parcelLib = maps.split("\n").map((l) => l.trim().split(/\s+/).pop()).find((p) => p && p.includes("@parcel/watcher"));
  if (!parcelLib) wrong.push("the :3011 server (pid " + pid + ") has no @parcel/watcher native module mapped");

  const files = transcriptInodes();
  const watched = watchedInodes(pid);
  const onFiles = watched.filter((ino) => files.has(ino)).length;
  if (onFiles > 0) wrong.push("pid " + pid + " holds " + onFiles + " inotify watches on .jsonl transcript files (of " + watched.length + " watches, " + files.size + " transcripts) — a per-file watcher is still running");

  const src = fs.readFileSync(SERVICE, "utf8");
  if (/from\s+['"]chokidar['"]|require\(\s*['"]chokidar['"]\s*\)|import\(\s*['"]chokidar['"]\s*\)/.test(src)) wrong.push("sessions-watcher.service.ts still imports chokidar");
  if (!/['"]@parcel\/watcher['"]/.test(src)) wrong.push("sessions-watcher.service.ts does not import @parcel/watcher");

  const seen = [];
  for (const [w, h] of SIZES) {
    const walk = { app: "cloudcli", sizes: [{ width: w, height: h }], steps: [{ open: "rnd" }, { wait: 1500 }, { step: "look", run: look }] };
    const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), timeoutMs: 130000 });
    const got = readings(ran.stdout).find((r) => r.w === w) ?? readings(ran.stdout)[0];
    if (!got) return cannotRun("the walk at " + w + "x" + h + " gave no reading (exit " + ran.status + "): " + (String(ran.stdout) + String(ran.stderr)).trim().split("\n").slice(-2).join(" ").slice(0, 300));
    if (got.w !== w || got.h !== h) return cannotRun("the walk drew at " + got.w + "x" + got.h + ", not " + w + "x" + h);
    if (got.ready !== "complete" || got.text === 0 || got.root === 0) wrong.push("the app did not draw at " + w + "x" + h + ": " + JSON.stringify(got));
    else seen.push(w + "x" + h);
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("pid " + pid + " maps " + parcelLib + ", holds " + watched.length + " inotify watches and none on its " + files.size + " transcripts, the service imports @parcel/watcher and not chokidar, the app drew at " + seen.join(" and "));
});