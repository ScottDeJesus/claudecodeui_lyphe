// protects: server/shared/dispatcher-store-watch.service.ts
// writes: none
// The store watch's cases lane (test-suite-screen, seam A). A commit to the dispatcher's store (dispatcher.db or its -wal)
// pokes the cases lane directly, about SETTLE_MS (300 ms) after the burst's first event, whatever the board counter says,
// and the roadmap lane only when the board gate lets it: the gate's first check after start, then only a moved counter.
// A case's run moves no board counter, so this poke is how the test suite's held reading learns of a run (MAN-9845).
// Built over a scratch DISPATCHER_HOME whose board counter never moves; a write to another file of that folder pokes no
// cases. Nothing of the operator's is read or written.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const WATCH = new URL("../../server/shared/dispatcher-store-watch.service.ts", import.meta.url).href;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const firstLine = (error: unknown): string => String((error as any)?.message ?? error).split("\n")[0].slice(0, 160);

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const scratch: string = await scratchDir(t, "cases-lane");
  const home = path.join(scratch, "dispatcher");
  const accounts = path.join(scratch, "claude_account");
  for (const dir of [home, path.join(home, "status"), accounts, path.join(scratch, "run")]) fs.mkdirSync(dir, { recursive: true });
  const wal = path.join(home, "dispatcher.db-wal");
  const other = path.join(home, "notes.txt");
  for (const file of [path.join(home, "dispatcher.db"), wal, other]) fs.writeFileSync(file, "");
  const env = { HOME: process.env.HOME ?? "", PATH: process.env.PATH ?? "", DISPATCHER_HOME: home, PLAN_RUNNER_CLAUDE_ACCOUNT_HOME: accounts, XDG_RUNTIME_DIR: path.join(scratch, "run") };

  const { createDispatcherStoreWatch } = await import(WATCH);
  const errors: string[] = [];
  let boardReads = 0;
  const watch = createDispatcherStoreWatch({
    logError: (message: string) => errors.push(message),
    readLaneStamps: async () => { boardReads += 1; return { ok: true, version: { board: 7, rnd: 7, arete: 7, housekeeping: 7 } }; },
    env,
  });
  const cases: number[] = [];
  const roadmap: number[] = [];
  try {
    watch.attach("cases", () => cases.push(Date.now()));
  } catch (error) {
    return broken("the store watch has no cases lane to attach to: " + firstLine(error));
  }
  watch.attach("roadmap", () => roadmap.push(Date.now()));
  watch.start();
  t.defer(() => watch.stop());
  await sleep(800);
  cases.length = 0;
  roadmap.length = 0;

  fs.appendFileSync(other, "x\n");
  await sleep(800);
  if (cases.length > 0) return broken("a write to notes.txt in the store folder poked the cases lane " + cases.length + " time(s)");

  const first = Date.now();
  fs.appendFileSync(wal, "a");
  await sleep(1000);
  fs.appendFileSync(wal, "b");
  await sleep(1400);

  if (cases.length !== 2) return broken("two WAL appends a second apart poked cases " + cases.length + " time(s), not 2 (roadmap " + roadmap.length + ", board reads " + boardReads + ")");
  if (roadmap.length !== 1) return broken("with a board counter that never moves roadmap was poked " + roadmap.length + " time(s), not 1 (the gate's first check); board reads " + boardReads);
  const lag = cases[0] - first;
  if (lag < 150 || lag > 900) return broken("the first cases poke came " + lag + " ms after its write, not about 300 ms");
  if (errors.length > 0) return broken("the watch logged: " + errors[0].slice(0, 200));
  return held("two WAL appends a second apart: cases poked 2 times (the first " + lag + " ms after its write), roadmap 1 (the gate's first check, " + boardReads + " board reads); a notes.txt write poked no cases");
});
