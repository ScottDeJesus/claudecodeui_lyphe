// protects: server/modules/dispatch-souls/dispatch-souls.module.ts, server/modules/dispatch-souls/launch-watch.service.ts, server/modules/dispatch-souls/soul-launch.service.ts, server/modules/dispatch-souls/soul-launch.transport.ts, server/modules/dispatch-souls/dispatch-souls.routes.ts
// writes: none
//
// The souls lane reads incrementally (card b-157-c-2401): the watch names the launch folder that moved, the lane keeps a
// launch id -> files cache, and a pass re-reads only the dirty launches and the ones with no receipt; every other launch
// is classified again from the cache with no I/O. This case starts the real module over a scratch state root holding 150
// ended launches, one ended launch A and one running launch R (copies of the newest ended launch on the box, stamped now),
// counts every fs read, stat and listing the process makes, rewrites A's result.json once the first picture stands, and
// holds the pass that follows to touching no path of the 150 untouched launches, and its frame to equal a full
// snapshotLaunches of the same tree. Then it walks the live app at 1440x900 and 390x844, reads the lane's seed route from the
// signed-in page, and holds every ended launch whose files have not moved for a minute to the entry a full read of the live
// root gives for it. Before the cure every pass re-read all 150 folders.

import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";
import { webWalk } from "../lib/web_walk.mjs";

const REPO = "/home/lyphe/.claude/claudecodeui_lyphe";
const MODULE = REPO + "/server/modules/dispatch-souls/dispatch-souls.module.ts";
const SERVICE = REPO + "/server/modules/dispatch-souls/soul-launch.service.ts";
const WEBSOCKET = REPO + "/server/modules/websocket/index.ts";
const PROVIDERS = REPO + "/server/modules/providers/index.ts";
const LIVE_SOULS = path.join(os.homedir(), ".claude", "state", "dispatch-souls");
const SEED_ROUTE = "/api/dispatch-souls/launches";
const CLEAN = 150;
const KEEP_S = 6 * 60 * 60;
const STILL_MS = 60000;
const LOOK_MS = 3000;
const LOG_HEAD = 65536;
const WANT = ["1440x900", "390x844"];
const COUNTED = ["readFileSync", "openSync", "statSync", "lstatSync", "existsSync", "readdirSync", "accessSync", "opendirSync", "readlinkSync"];
const RECORD_FILES = ["spec.json", "result.json", "launcher.pid", "child.pid", "child.log"];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const firstLine = (error: any) => String(error && error.message ? error.message : error).split("\n")[0];
const idOf = (entry: any): string => String(entry?.launch_id ?? entry?.launchId ?? entry?.id ?? "");

function newestEndedLaunch(): string | null {
  let best: string | null = null;
  let bestAt = 0;
  for (const name of fs.readdirSync(LIVE_SOULS)) {
    try {
      const at = fs.statSync(path.join(LIVE_SOULS, name, "result.json")).mtimeMs;
      if (at > bestAt && fs.existsSync(path.join(LIVE_SOULS, name, "spec.json"))) {
        best = name;
        bestAt = at;
      }
    } catch {
      // a launch still out has no receipt yet: not one to copy
    }
  }
  return best;
}

function stampedJson(text: string, keys: string[], nowS: number): string {
  const value = JSON.parse(text);
  for (const key of keys) if (typeof value[key] === "number") value[key] = nowS;
  return JSON.stringify(value);
}

function putAtomically(file: string, body: string): void {
  const scratch = path.join(path.dirname(file), "." + path.basename(file) + ".tmp");
  fs.writeFileSync(scratch, body);
  fs.renameSync(scratch, file);
}

const touched: string[] = [];
let counting = false;
const originals = new Map<string, any>();
function instrument(): void {
  for (const name of COUNTED) {
    const original = (fs as any)[name];
    if (typeof original !== "function") continue;
    originals.set(name, original);
    (fs as any)[name] = function (this: any, ...args: any[]) {
      if (counting) {
        const target = args[0];
        if (typeof target === "string") touched.push(target);
        else if (target instanceof URL) touched.push(target.pathname);
        else if (Buffer.isBuffer(target)) touched.push(target.toString());
      }
      return original.apply(this, args);
    };
  }
  syncBuiltinESMExports();
}
function restore(): void {
  for (const [name, original] of originals) (fs as any)[name] = original;
  syncBuiltinESMExports();
}

function byId(list: any[]): Map<string, string> {
  return new Map(list.map((entry) => [idOf(entry), JSON.stringify(entry)]));
}

function firstDifference(left: string, right: string): string {
  const a = JSON.parse(left);
  const b = JSON.parse(right);
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) return key + ": " + JSON.stringify(a[key])?.slice(0, 60) + " vs " + JSON.stringify(b[key])?.slice(0, 60);
  }
  return "(no field differs)";
}

const probe = `async ({page}) => {
  await page.waitForTimeout(1000);
  return await page.evaluate(async (route) => {
    const headers = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && /token/i.test(key)) { headers.Authorization = 'Bearer ' + localStorage.getItem(key); break; }
    }
    const answer = await fetch(route, { headers, credentials: 'include' });
    let body = null;
    try { body = await answer.json(); } catch (e) { body = null; }
    return { probe: 'souls-seed', w: innerWidth, h: innerHeight, status: answer.status, at: Date.now(), launches: body && Array.isArray(body.launches) ? body.launches : null };
  }, ${JSON.stringify(SEED_ROUTE)});
}`;

function collect(value: any, out: any[]): any[] {
  if (value === null || typeof value !== "object") return out;
  if (value.probe === "souls-seed") { out.push(value); return out; }
  for (const inner of Object.values(value)) collect(inner, out);
  return out;
}

function newestRecordMs(dir: string): number {
  let newest = 0;
  for (const name of RECORD_FILES) {
    try { newest = Math.max(newest, fs.statSync(path.join(dir, name)).mtimeMs); } catch { /* absent: not a write */ }
  }
  return newest;
}

runCase(async (t: any) => {
  const source = newestEndedLaunch();
  if (source === null) return cannotRun("no ended launch in " + LIVE_SOULS + " to copy a spec.json and result.json from");
  const root = await scratchDir(t, "souls-cache");
  const souls = path.join(root, "dispatch-souls");
  const cpuWaitDir = path.join(root, "pacer", "cpu-wait");
  for (const dir of [souls, path.join(root, "dispatch-chains"), cpuWaitDir]) fs.mkdirSync(dir, { recursive: true });
  process.env.DISPATCH_SOULS_STATE_DIR = souls;
  process.env.PLAN_RUNNER_PACER_HOME = path.join(root, "pacer");
  process.env.DATABASE_PATH = path.join(root, "auth.db");

  const live = (name: string): string | null => { try { return fs.readFileSync(path.join(LIVE_SOULS, source, name), "utf8"); } catch { return null; } };
  const specText = live("spec.json")!;
  const resultText = live("result.json")!;
  const briefText = live("brief.md");
  let logHead: Buffer | null = null;
  try {
    const fd = fs.openSync(path.join(LIVE_SOULS, source, "child.log"), "r");
    const buffer = Buffer.alloc(LOG_HEAD);
    const got = fs.readSync(fd, buffer, 0, LOG_HEAD, 0);
    fs.closeSync(fd);
    logHead = buffer.subarray(0, got);
  } catch { logHead = null; }
  const rename = (text: string, id: string) => text.split(LIVE_SOULS).join(souls).split(source).join(id);
  const nowS = Date.now() / 1000;
  const make = (id: string, startedS: number, endedS: number | null): void => {
    const dir = path.join(souls, id);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "spec.json"), stampedJson(rename(specText, id), ["started_at", "created_at"], startedS));
    if (briefText !== null) fs.writeFileSync(path.join(dir, "brief.md"), briefText);
    if (logHead !== null) fs.writeFileSync(path.join(dir, "child.log"), logHead);
    if (endedS !== null) fs.writeFileSync(path.join(dir, "result.json"), stampedJson(rename(resultText, id), ["ended_at", "finished_at"], endedS));
    else {
      fs.writeFileSync(path.join(dir, "launcher.pid"), String(process.pid));
      fs.writeFileSync(path.join(dir, "child.pid"), String(process.pid));
    }
  };
  const cleanIds: string[] = [];
  for (let i = 0; i < CLEAN; i++) {
    const id = "dispatch-casecache-20261210-050000-c" + String(i).padStart(3, "0");
    cleanIds.push(id);
    make(id, nowS - 3600 + i, nowS - 1800 + i);
  }
  const launchA = "dispatch-casecache-20261210-050000-a000";
  const launchR = "dispatch-casecache-20261210-050000-r000";
  make(launchA, nowS - 1200, nowS - 900);
  make(launchR, nowS - 600, null);
  const hitsOnClean = (): number => touched.filter((p) => cleanIds.some((id) => p.includes(id))).length;

  let websocket: any;
  let soulsModule: any;
  let service: any;
  let providers: any;
  try {
    websocket = await import(WEBSOCKET);
    soulsModule = await import(MODULE);
    service = await import(SERVICE);
    providers = await import(PROVIDERS);
  } catch (error) {
    return broken("the dispatch-souls module does not load: " + firstLine(error));
  }
  const frames: Array<{ at: number; text: string }> = [];
  websocket.connectedClients.add({
    readyState: websocket.WS_OPEN_STATE,
    send: (message: unknown) => {
      const text = typeof message === "string" ? message : String(message);
      if (text.includes("soul_launch_state")) frames.push({ at: Date.now(), text });
    },
  });

  const wrong: string[] = [];
  instrument();
  let firstHits = 0;
  let secondHits = 0;
  let secondSample: string[] = [];
  let changed: any[] | null = null;
  let full: any[] = [];
  const lane = soulsModule.createDispatchSoulsModule({
    watchSubagentTranscripts: providers.defineSubagentTranscriptWatch,
    readTranscript: providers.readClaudeTranscriptBySessionId,
  });
  try {
    counting = true;
    lane.start();
    const first = (await lane.launches()) ?? [];
    await wait(800);
    counting = false;
    firstHits = hitsOnClean();
    const firstA = byId(first).get(launchA);
    if (firstA === undefined) return cannotRun("the first picture of the scratch root does not hold launch A (" + first.length + " launches): the copied launch does not classify inside the window");
    touched.length = 0;
    const since = Date.now();
    putAtomically(path.join(souls, launchA, "result.json"), stampedJson(rename(resultText, launchA), ["ended_at", "finished_at"], nowS - 300));
    counting = true;
    const deadline = since + LOOK_MS;
    while (Date.now() < deadline && changed === null) {
      for (const frame of frames) {
        if (frame.at < since) continue;
        const launches = JSON.parse(frame.text).launches ?? [];
        const entry = byId(launches).get(launchA);
        if (entry !== undefined && entry !== firstA) changed = launches;
      }
      await wait(20);
    }
    await wait(600);
    counting = false;
    secondHits = hitsOnClean();
    secondSample = touched.filter((p) => cleanIds.some((id) => p.includes(id))).slice(0, 3);
  } finally {
    counting = false;
    lane.stop();
    restore();
  }
  if (firstHits === 0) return cannotRun("the counted fs calls saw no read of the 150 untouched launches during the first pass: this case cannot see the lane's reads");
  if (changed === null) wrong.push("no soul_launch_state frame within " + LOOK_MS + " ms of A's rewritten result.json carried A's new receipt");
  else {
    full = service.snapshotLaunches(souls, Date.now() / 1000, KEEP_S, undefined, new Map(), cpuWaitDir);
    const fullById = byId(full);
    const frameById = byId(changed);
    const differ = [...new Set([...fullById.keys(), ...frameById.keys()])].filter((id) => fullById.get(id) !== frameById.get(id));
    if (differ.length > 0) wrong.push("the frame after A's write differs from a full snapshotLaunches of the scratch tree at " + differ.length + " launch(es), first " + differ[0] + (fullById.has(differ[0]) && frameById.has(differ[0]) ? " (" + firstDifference(frameById.get(differ[0])!, fullById.get(differ[0])!) + ")" : " (in one picture only)"));
  }
  if (secondHits > 0) wrong.push("the pass after one write to launch A made " + secondHits + " fs reads, stats or listings under the 150 untouched launches (first pass " + firstHits + "), e.g. " + secondSample.map((p) => path.relative(souls, p)).join(", "));

  // The live server, from a signed-in page at both widths.
  const walkStart = Date.now();
  const walk = { app: "cloudcli", sizes: ["desktop", "phone"], steps: [{ open: "rnd" }, { step: "souls-seed", run: probe }] };
  const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), timeoutMs: 200000 });
  const readings: any[] = [];
  for (const line of String(ran.stdout).split("\n")) { try { collect(JSON.parse(line), readings); } catch { continue; } }
  const bySize = new Map(readings.map((r) => [r.w + "x" + r.h, r]));
  const missing = WANT.filter((size) => !bySize.has(size) || !Array.isArray(bySize.get(size).launches));
  let compared = 0;
  if (missing.length === 0) {
    const liveFull = byId(service.snapshotLaunches(LIVE_SOULS, Date.now() / 1000, KEEP_S, undefined, new Map()));
    for (const size of WANT) {
      const served = bySize.get(size).launches as any[];
      const bad: string[] = [];
      for (const entry of served) {
        const id = idOf(entry);
        const dir = path.join(LIVE_SOULS, id);
        if (!liveFull.has(id) || !fs.existsSync(path.join(dir, "result.json"))) continue;
        if (newestRecordMs(dir) > walkStart - STILL_MS) continue;
        compared += 1;
        const mine = JSON.stringify(entry);
        if (mine !== liveFull.get(id)) bad.push(id + " (" + firstDifference(mine, liveFull.get(id)!) + ")");
      }
      if (bad.length > 0) wrong.push(size + ": the live seed gives " + bad.length + " still ended launch(es) unlike a full read, first " + bad[0]);
    }
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  if (missing.length > 0) return cannotRun("the walk gave no seed reading at " + missing.join(", ") + " (exit " + ran.status + ", read " + readings.map((r) => r.w + "x" + r.h + ":" + r.status).join(",") + "): " + (String(ran.stdout) + String(ran.stderr)).trim().split("\n").slice(-2).join(" ").slice(0, 300));
  return held("one write to A: the next pass touched no path of the 150 untouched launches (first pass " + firstHits + ") and its frame equals a full read; at 1440x900 and 390x844 the live seed matched a full read on " + compared + " still ended launch entries");
});