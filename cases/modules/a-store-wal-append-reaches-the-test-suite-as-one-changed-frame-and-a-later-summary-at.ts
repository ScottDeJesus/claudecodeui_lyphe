// protects: server/shared/dispatcher-store-watch.service.ts, server/modules/test-suite/test-suite.module.ts, server/modules/test-suite/test-suite.reading.ts
// writes: none
// Told end to end, the server's half (test-suite-screen, seam G): the REAL store watch over a scratch DISPATCHER_HOME whose
// board counter never moves, the REAL test-suite module attached to it, a stand-in cases binary that prints one row of the
// live list and logs each call, and a stand-in socket in connectedClients. A dispatcher.db-wal append is the store write a
// hand run makes. The joint judged here is the lane name both sides agree on and the stale -> hint -> re-read chain.
// FAULT is a probe's: it moves the module's cases attach to another lane, to show the case can fail; the case passes none.

import fs from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const WATCH = new URL("../../server/shared/dispatcher-store-watch.service.ts", import.meta.url).href;
const MODULE = new URL("../../server/modules/test-suite/index.ts", import.meta.url).href;
const STATE = new URL("../../server/modules/websocket/services/websocket-state.service.ts", import.meta.url).href;
const DATABASE = new URL("../../server/modules/database/index.ts", import.meta.url).href;
const CASES = path.join(os.homedir(), ".claude", "scripts", "cases");
const FAULT: string | null = null;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const firstLine = (error: unknown): string => String((error as any)?.message ?? error).split("\n")[0].slice(0, 160);

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const folder: string = await scratchDir(t, "told-joint");
  process.env.DATABASE_PATH = path.join(folder, "auth.db");
  process.env.KANBAN_ATTACHMENTS_ROOT = path.join(folder, "attachments");
  const { initializeDatabase } = await import(DATABASE);
  await initializeDatabase();

  const sessionless = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("CLAUDE")));
  let listText = "";
  try {
    listText = execFileSync(CASES, ["list", "--json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 90000, env: sessionless });
  } catch (error) {
    return cannotRun("the house's cases door did not answer list: " + firstLine(error));
  }
  const body = JSON.parse(listText);
  const rows: any[] | null = Array.isArray(body) ? body : Array.isArray(body?.cases) ? body.cases : null;
  if (rows === null || rows.length === 0) return cannotRun("cases list --json printed no rows to read");
  fs.writeFileSync(path.join(folder, "list.json"), JSON.stringify(Array.isArray(body) ? [rows[0]] : { ...body, cases: [rows[0]] }));
  const stub = path.join(folder, "stand-in-cases");
  fs.writeFileSync(stub, [
    "#!/bin/sh",
    "D=" + JSON.stringify(folder),
    'printf "%s\\n" "$*" >> "$D/calls.txt"',
    'case "$1" in',
    '  list) exec /bin/cat "$D/list.json" ;;',
    '  *) echo "athena stand-in: $1 is not answered here" >&2; exit 2 ;;',
    "esac",
    "",
  ].join("\n"), { mode: 0o755 });
  const callsFile = path.join(folder, "calls.txt");
  const lists = (): number => (fs.existsSync(callsFile) ? fs.readFileSync(callsFile, "utf8").split("\n").filter((line) => line.split(" ")[0] === "list").length : 0);

  const home = path.join(folder, "dispatcher");
  const accounts = path.join(folder, "claude_account");
  for (const dir of [home, path.join(home, "status"), accounts, path.join(folder, "run")]) fs.mkdirSync(dir, { recursive: true });
  const wal = path.join(home, "dispatcher.db-wal");
  const other = path.join(home, "notes.txt");
  for (const file of [path.join(home, "dispatcher.db"), wal, other]) fs.writeFileSync(file, "");
  const env = { HOME: process.env.HOME ?? "", PATH: process.env.PATH ?? "", DISPATCHER_HOME: home, PLAN_RUNNER_CLAUDE_ACCOUNT_HOME: accounts, XDG_RUNTIME_DIR: path.join(folder, "run") };

  const { createDispatcherStoreWatch } = await import(WATCH);
  const errors: string[] = [];
  const watch = createDispatcherStoreWatch({ logError: (message: string) => errors.push(message), readLaneStamps: async () => ({ ok: true, version: { board: 7, rnd: 7, arete: 7, housekeeping: 7 } }), env });
  const lanes = FAULT === null ? watch : { ...watch, attach: (lane: string, fn: () => void) => watch.attach(lane === "cases" ? FAULT : lane, fn) };

  const state: any = await import(STATE);
  const frames: number[] = [];
  const socket = { readyState: state.WS_OPEN_STATE ?? 1, send: (message: string) => { if (JSON.parse(message).kind === "test_suite_changed") frames.push(Date.now()); } };
  state.connectedClients.add(socket);
  t.defer(() => state.connectedClients.delete(socket));

  let mod: any;
  try {
    mod = await import(MODULE);
  } catch (error) {
    return broken("server/modules/test-suite would not load: " + firstLine(error));
  }
  const saved = process.env.CASES_BIN;
  process.env.CASES_BIN = stub;
  const made = mod.createTestSuiteModule(lanes);
  if (saved === undefined) delete process.env.CASES_BIN;
  else process.env.CASES_BIN = saved;

  watch.start();
  t.defer(() => watch.stop());
  await sleep(300);
  // The board gate's first check after start pokes roadmap once on the first store write; it is spent here, before the
  // module attaches, as the live server spent it long ago, so the frame below can only come through the cases lane.
  fs.appendFileSync(wal, "p");
  await sleep(1200);
  made.start();
  t.defer(() => made.stop());

  const express = (await import("express")).default;
  const app = express();
  app.use("/api/test-suite", made.router);
  const server: any = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  t.defer(() => new Promise((resolve) => server.close(resolve)));
  const origin = "http://127.0.0.1:" + server.address().port + "/api/test-suite";
  const summary = async (): Promise<{ status: number; at: unknown }> => {
    const answer = await fetch(origin);
    const json: any = await answer.json().catch(() => null);
    return { status: answer.status, at: json?.at };
  };

  const a = await summary();
  if (a.status !== 200 || typeof a.at !== "number") return broken("GET /api/test-suite over the stand-in answered " + a.status + " with at " + String(a.at));
  await sleep(50);
  const b = await summary();
  if (b.at !== a.at || lists() !== 1) return broken("two summaries with no store write between answered at " + a.at + " then " + String(b.at) + " from " + lists() + " list reads, not one held reading");

  fs.appendFileSync(other, "x\n");
  await sleep(900);
  const c = await summary();
  if (frames.length !== 0 || c.at !== a.at) return broken("a write to notes.txt in the store folder sent " + frames.length + " frame(s) and moved at to " + String(c.at));

  const wrote = Date.now();
  fs.appendFileSync(wal, "a");
  while (frames.length === 0 && Date.now() - wrote < 3000) await sleep(50);
  if (frames.length !== 1) return broken("a dispatcher.db-wal append sent " + frames.length + " test_suite_changed frame(s) within 3 s, not 1 (the store watch's cases poke did not reach the module)");
  const lag = frames[0] - wrote;
  if (lists() !== 1) return broken("the poke itself ran the list (" + lists() + " list reads before any page asked)");
  const d = await summary();
  if (typeof d.at !== "number" || !(d.at > (a.at as number)) || lists() !== 2) return broken("after the poke the summary answered at " + String(d.at) + " (was " + a.at + ") from " + lists() + " list reads, not a later at from one more read");

  fs.appendFileSync(wal, "b");
  await sleep(400);
  fs.appendFileSync(wal, "c");
  await sleep(1500);
  if (frames.length !== 1) return broken("two more WAL appends inside the 10 s gap sent " + (frames.length - 1) + " more frame(s), not 0");
  if (lists() !== 2) return broken("two more pokes with no page asking ran " + (lists() - 2) + " list read(s), not 0");
  if (errors.length > 0) return broken("the watch logged: " + errors[0].slice(0, 200));
  return held("same at across two summaries and a notes.txt write; one WAL append -> 1 frame " + lag + " ms later and a later at from read 2; two more appends in the gap -> 0 frames, 0 reads");
});
