// protects: server/shared/dispatcher-store-watch.service.ts, server/modules/arete/arete.module.ts
// writes: none
// The housekeeping lane of the store watch (housekeeping-tab, phase 5, seam I; INV-187: no timer, the relay reads on the watch's
// poke). A commit to the dispatcher's store (its WAL) that the board gate lets through pokes the housekeeping lane as it pokes
// arete's, and a write to another file of that folder pokes neither. Built over a scratch DISPATCHER_HOME whose board counter moves
// at every read, so the gate lets every write through. Nothing of the operator's is read or written.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const WATCH = new URL("../../server/shared/dispatcher-store-watch.service.ts", import.meta.url).href;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const firstLine = (error: unknown): string => String((error as any)?.message ?? error).split("\n")[0].slice(0, 160);

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const scratch: string = await scratchDir(t, "housekeeping-lane");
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
    readLaneStamps: async () => { boardReads += 1; return { ok: true, version: { board: boardReads, rnd: boardReads, arete: boardReads, housekeeping: boardReads } }; },
    env,
  });
  const housekeeping: number[] = [];
  const arete: number[] = [];
  try {
    watch.attach("housekeeping", () => housekeeping.push(Date.now()));
  } catch (error) {
    return broken("the store watch has no housekeeping lane to attach to: " + firstLine(error));
  }
  watch.attach("arete", () => arete.push(Date.now()));
  watch.start();
  t.defer(() => watch.stop());
  await sleep(800);
  housekeeping.length = 0;
  arete.length = 0;

  fs.appendFileSync(other, "x\n");
  await sleep(800);
  if (housekeeping.length + arete.length > 0) return broken("a write to notes.txt poked housekeeping " + housekeeping.length + " and arete " + arete.length + " time(s)");

  fs.appendFileSync(wal, "a");
  await sleep(1400);
  if (arete.length < 1) return broken("a WAL append the gate let through poked arete " + arete.length + " time(s) (board reads " + boardReads + "): the rig is wrong");
  if (housekeeping.length !== arete.length) return broken("a WAL append the gate let through poked housekeeping " + housekeeping.length + " time(s) and arete " + arete.length);
  if (errors.length > 0) return broken("the watch logged: " + errors[0].slice(0, 200));
  return held("a WAL append the gate let through poked housekeeping " + housekeeping.length + " and arete " + arete.length + " time(s) (" + boardReads + " board reads); a notes.txt write poked neither");
});
