// protects: server/modules/test-suite/, server/shared/cases-door.ts, server/shared/cases-stats.ts, server/shared/paced-hint.service.ts
// writes: none
// The test-suite module (test-suite-screen, seam C), made over a stand-in cases door and started on a stand-in store
// watch, its router mounted on a loopback port as server/index.ts mounts it (minus the sign-in guard, the server case's).
// The stand-in answers list and stats with what the house's door printed when the case began, can be told to refuse
// either, and hands show to the real door. Asserted: GET / counts every listed case by the word the door printed and a
// second GET reads nothing; /cases refuses an unknown word 400 naming it and filters failing; /case answers 404 for a pair
// the list never printed and runs no show, and a listed case whole; three pokes of the cases lane send ONE
// test_suite_changed frame, exactly { kind, at }, and read nothing; stats that do not answer leave the summary 200 with
// stats.ok false carrying the door's sentence; a list that does not answer is 502 with its sentence and holds nothing;
// stop() detaches; nothing under server/modules/test-suite arms an interval. Built over a scratch auth database.

import fs from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const MODULE = new URL("../../server/modules/test-suite/index.ts", import.meta.url).href;
const STATE = new URL("../../server/modules/websocket/services/websocket-state.service.ts", import.meta.url).href;
const DATABASE = new URL("../../server/modules/database/index.ts", import.meta.url).href;
const CASES = path.join(os.homedir(), ".claude", "scripts", "cases");
const MAX = 64 * 1024 * 1024;
const FAILING = new Set(["broken", "regressed", "can't run"]);
const COUNT_KEY: Record<string, string> = { holding: "holding", broken: "broken", regressed: "regressed", "can't run": "cant_run", "not run": "not_run", draft: "draft" };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const firstLine = (error: unknown): string => String((error as any)?.message ?? error).split("\n")[0].slice(0, 160);

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const folder: string = await scratchDir(t, "test-suite-module");
  process.env.DATABASE_PATH = path.join(folder, "auth.db");
  process.env.KANBAN_ATTACHMENTS_ROOT = path.join(folder, "attachments");
  const { initializeDatabase } = await import(DATABASE);
  await initializeDatabase();
  let mod: any;
  try {
    mod = await import(MODULE);
  } catch (error) {
    return broken("server/modules/test-suite would not load: " + firstLine(error));
  }
  if (typeof mod.createTestSuiteModule !== "function") return broken("server/modules/test-suite exports no createTestSuiteModule");

  const sessionless = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("CLAUDE")));
  let listText = "";
  let statsText = "";
  try {
    listText = execFileSync(CASES, ["list", "--json"], { encoding: "utf8", maxBuffer: MAX, timeout: 90000, env: sessionless });
    statsText = execFileSync(CASES, ["stats", "--days", "30", "--json"], { encoding: "utf8", maxBuffer: MAX, timeout: 90000, env: sessionless });
  } catch (error) {
    return cannotRun("the house's cases door did not answer list or stats: " + firstLine(error));
  }
  const body = JSON.parse(listText);
  const rows: any[] | null = Array.isArray(body) ? body : Array.isArray(body?.cases) ? body.cases : null;
  if (rows === null || rows.length === 0) return cannotRun("cases list --json printed no rows to read");
  fs.writeFileSync(path.join(folder, "list.json"), listText);
  fs.writeFileSync(path.join(folder, "stats.json"), statsText);
  const stub = path.join(folder, "stand-in-cases");
  fs.writeFileSync(stub, [
    "#!/bin/sh",
    "D=" + JSON.stringify(folder),
    'printf "%s\\n" "$*" >> "$D/calls.txt"',
    'case "$1" in',
    '  list) if [ -e "$D/fail-list" ]; then echo "athena stand-in: list refused" >&2; exit 2; fi; exec /bin/cat "$D/list.json" ;;',
    '  stats) if [ -e "$D/fail-stats" ]; then echo "athena stand-in: stats refused" >&2; exit 2; fi; exec /bin/cat "$D/stats.json" ;;',
    "  *) exec " + JSON.stringify(CASES) + ' "$@" ;;',
    "esac",
    "",
  ].join("\n"), { mode: 0o755 });
  const callsFile = path.join(folder, "calls.txt");
  const calls = (verb: string): string[] => (fs.existsSync(callsFile) ? fs.readFileSync(callsFile, "utf8").split("\n").filter((line) => line.split(" ")[0] === verb) : []);

  const state: any = await import(STATE);
  const frames: any[] = [];
  const socket = { readyState: state.WS_OPEN_STATE ?? 1, send: (message: string) => { const frame = JSON.parse(message); if (frame.kind === "test_suite_changed") frames.push(frame); } };
  state.connectedClients.add(socket);
  t.defer(() => state.connectedClients.delete(socket));
  let intervals = 0;
  const realSetInterval = globalThis.setInterval;
  (globalThis as any).setInterval = (...args: any[]) => {
    if (/modules\/test-suite\//.test(new Error().stack ?? "")) intervals += 1;
    return (realSetInterval as any)(...args);
  };
  t.defer(() => { globalThis.setInterval = realSetInterval; });

  const attached: string[] = [];
  let poke: any = null;
  let detached = 0;
  const watch = {
    attach: (lane: string, fn: () => void) => { attached.push(lane); poke = fn; return () => { detached += 1; poke = null; }; },
    start() {}, stop() {}, followChains() {},
  };
  const saved = process.env.CASES_BIN;
  process.env.CASES_BIN = stub;
  const made = mod.createTestSuiteModule(watch);
  if (saved === undefined) delete process.env.CASES_BIN;
  else process.env.CASES_BIN = saved;
  made.start();
  let stopped = false;
  t.defer(() => { if (!stopped) made.stop(); });
  if (attached.join(",") !== "cases") return broken("start() attached to [" + attached.join(", ") + "], not the cases lane alone");

  const express = (await import("express")).default;
  const app = express();
  app.use("/api/test-suite", made.router);
  const server: any = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  t.defer(() => new Promise((resolve) => server.close(resolve)));
  const origin = "http://127.0.0.1:" + server.address().port + "/api/test-suite";
  const get = async (route: string) => {
    const response = await fetch(origin + route, { signal: AbortSignal.timeout(90000) });
    const text = await response.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch {}
    return { status: response.status, json, text };
  };

  const s1 = await get("/");
  if (s1.status !== 200) return broken("GET / answered " + s1.status + ": " + s1.text.slice(0, 200));
  const want: Record<string, number> = { cases: rows.length, holding: 0, broken: 0, regressed: 0, cant_run: 0, not_run: 0, draft: 0 };
  for (const row of rows) { const key = COUNT_KEY[row.word]; if (key) want[key] += 1; }
  const total = s1.json?.total ?? {};
  const off = Object.keys(want).filter((key) => total[key] !== want[key]);
  if (off.length > 0) return broken("GET / total differs from the printed words at " + off.map((key) => key + " " + total[key] + " vs " + want[key]).join(", "));
  const order = [...new Set(rows.map((row) => row.suite))];
  const suites = (s1.json.suites ?? []).map((suite: any) => suite.name);
  if (suites.join(",") !== order.join(",")) return broken("GET / suites stand as [" + suites.join(", ") + "], not the list's order [" + order.join(", ") + "]");
  if (s1.json.stats?.ok !== true) return broken("GET / stats part did not stand: " + JSON.stringify(s1.json.stats).slice(0, 200));
  if (calls("list").length !== 1 || calls("stats").length !== 1) return broken("one reading ran list " + calls("list").length + " and stats " + calls("stats").length + " times");
  await get("/");
  if (calls("list").length !== 1) return broken("a second GET / with no poke read the door again");

  const bad = await get("/cases?word=athena-nonsense");
  if (bad.status !== 400 || !/word/.test(String(bad.json?.error))) return broken("GET /cases?word=athena-nonsense answered " + bad.status + " " + bad.text.slice(0, 120) + ", not 400 naming word");
  const failing = rows.filter((row) => FAILING.has(row.word)).length;
  const p = await get("/cases?word=failing&order=checked&limit=3");
  if (p.status !== 200 || p.json?.total !== failing || !Array.isArray(p.json?.rows) || p.json.rows.length > 3 || p.json.rows.some((row: any) => !FAILING.has(row.word))) {
    return broken("/cases?word=failing&order=checked&limit=3 answered " + p.status + " total " + p.json?.total + " (the list holds " + failing + " failing), " + p.json?.rows?.length + " rows");
  }

  const suiteOf = encodeURIComponent(rows[0].suite);
  const ghost = await get("/case?suite=" + suiteOf + "&name=athena-no-such-case-ever");
  if (ghost.status !== 404) return broken("/case for a name the list never printed answered " + ghost.status + ", not 404");
  if (calls("show").length !== 0) return broken("a pair the list never printed reached the door: " + calls("show")[0]);
  const one = await get("/case?suite=" + suiteOf + "&name=" + encodeURIComponent(rows[0].name));
  if (one.status !== 200 || one.json?.name !== rows[0].name || !Array.isArray(one.json?.runs)) return broken("/case for the first listed case answered " + one.status + " " + one.text.slice(0, 160));
  if (calls("show").length !== 1) return broken("one /case ran show " + calls("show").length + " times");

  if (frames.length !== 0) return broken(frames.length + " test_suite_changed frame(s) went out before any poke");
  if (typeof poke !== "function") return broken("the module's cases poke is not attached");
  const firstPokeAt = Date.now();
  poke(); poke(); poke();
  await sleep(50);
  if (frames.length !== 1) return broken("three pokes in a row sent " + frames.length + " test_suite_changed frames at once, not 1");
  if (Object.keys(frames[0]).sort().join(",") !== "at,kind" || typeof frames[0].at !== "number") return broken("the frame is not exactly { kind, at }: " + JSON.stringify(frames[0]));
  if (calls("list").length !== 1) return broken("a poke read the door by itself (list ran " + calls("list").length + " times)");

  fs.writeFileSync(path.join(folder, "fail-stats"), "");
  const s2 = await get("/");
  if (s2.status !== 200 || s2.json?.stats?.ok !== false || !String(s2.json?.stats?.error).includes("athena stand-in: stats refused") || s2.json?.total?.cases !== rows.length) {
    return broken("with stats refused GET / answered " + s2.status + " stats " + JSON.stringify(s2.json?.stats).slice(0, 160) + " total " + s2.json?.total?.cases);
  }
  fs.rmSync(path.join(folder, "fail-stats"));
  fs.writeFileSync(path.join(folder, "fail-list"), "");
  poke();
  const s3 = await get("/");
  if (s3.status !== 502 || !String(s3.json?.error).includes("athena stand-in: list refused")) return broken("with list refused GET / answered " + s3.status + " " + s3.text.slice(0, 160));
  fs.rmSync(path.join(folder, "fail-list"));
  const before = calls("list").length;
  const s4 = await get("/");
  if (s4.status !== 200 || calls("list").length !== before + 1) return broken("after a failed reading the next GET / answered " + s4.status + " having run list " + (calls("list").length - before) + " times, not 1");

  made.stop();
  stopped = true;
  if (detached !== 1) return broken("stop() detached " + detached + " times");
  await sleep(300);
  const elapsed = Date.now() - firstPokeAt;
  if (elapsed < 9500 && frames.length !== 1) return broken(frames.length + " frames within " + elapsed + " ms of the first poke, not 1");
  if (intervals > 0) return broken("server/modules/test-suite armed " + intervals + " interval(s)");
  return held("GET / counted " + rows.length + " cases by their printed words, a repeat read nothing; /cases 400 on an unknown word, failing total " + failing + "; /case 404 with no show, the listed case whole; 3 pokes, 1 frame; stats refused 200 ok:false; list refused 502; stop detached; no interval");
});
