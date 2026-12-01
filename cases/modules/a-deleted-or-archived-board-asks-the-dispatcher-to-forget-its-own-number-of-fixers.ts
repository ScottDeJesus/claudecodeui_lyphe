// A BOARD THAT IS GONE KEEPS NO NUMBER: each board's own number of fixers lives in the dispatcher's cards.toml under
// [boards], and the brief that made it so says it "must be gone when a board is archived or deleted". The board-dispatch
// module asks `dispatcher card config --board <id> --forget` on the write that takes a board away; this case archives one
// empty board and deletes another, and reads which of the two the dispatcher was asked to forget.
//
// The dispatcher is a stand-in written into this case's scratch folder (DISPATCHER_BIN) that records each call; every
// write lands in a database this case creates there. Nothing reaches the real dispatcher or the real cards.toml.
//
// protects: server/modules/kanban-dispatch/kanban-dispatch.module.ts, server/modules/kanban-dispatch/kanban-dispatch.fixers.ts
// writes: none

import { chmod, readFile, writeFile } from "node:fs/promises";
import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const STAND_IN = `#!/usr/bin/env node
const fs = require("node:fs"); const path = require("node:path");
const home = path.dirname(process.argv[1]); const argv = process.argv.slice(2);
let input = ""; process.stdin.on("data", (c) => (input += c)); process.stdin.on("end", () => {
  fs.appendFileSync(path.join(home, "calls.jsonl"), JSON.stringify({ argv }) + "\\n");
  if (argv[0] === "card" && argv[1] === "notes") console.log("[]");
  else if (argv[0] === "card" && argv[1] === "config") console.log(JSON.stringify({ board: argv[argv.indexOf("--board") + 1], width: 1 }));
  else console.log("TOLD card x/y — queued");
});
`;

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const folder: string = await scratchDir(t, "board-gone-forgets");
  process.env.DATABASE_PATH = path.join(folder, "auth.db");
  // The board-dispatch lane refuses a scratch auth.db beside the live dispatcher store, so the rig names its own.
  process.env.DISPATCHER_HOME = path.join(folder, "state", "dispatcher");
  process.env.KANBAN_ATTACHMENTS_ROOT = path.join(folder, "attachments");
  const bin = path.join(folder, "dispatcher");
  await writeFile(bin, STAND_IN);
  await chmod(bin, 0o755);
  process.env.DISPATCHER_BIN = bin;
  const callsFile = path.join(folder, "calls.jsonl");
  const forgotten = async (): Promise<string[]> =>
    fs.existsSync(callsFile)
      ? (await readFile(callsFile, "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line).argv as string[])
          .filter((argv) => argv[0] === "card" && argv[1] === "config" && argv.includes("--forget"))
          .map((argv) => argv[argv.indexOf("--board") + 1])
      : [];

  const { initializeDatabase } = await import("../../server/modules/database/index.ts");
  await initializeDatabase();
  const kanban: any = await import("../../server/modules/kanban/index.ts");
  let mod: any;
  try {
    mod = await import("../../server/modules/kanban-dispatch/index.ts");
  } catch (error) {
    return broken(`server/modules/kanban-dispatch/index.ts would not load: ${String((error as Error)?.message ?? error).split("\n")[0]}`);
  }
  const quiet = { log: console.log, error: console.error };
  console.log = () => {};
  console.error = () => {};
  t.defer(() => { console.log = quiet.log; console.error = quiet.error; });
  const storeWatch = { attach: () => () => {}, followChains: () => {}, start: () => {}, stop: () => {} };
  const made: any = mod.createKanbanDispatchModule(storeWatch);
  t.defer(() => made.stop());

  const boards = kanban.kanbanBoardsService;
  const remove = boards.deleteBoard?.bind(boards) ?? Object.values(kanban).map((s: any) => s?.deleteBoard?.bind(s)).find(Boolean);
  if (typeof remove !== "function") return cannotRun("the kanban barrel offers no deleteBoard, so no board can be deleted here");
  const archived = boards.createBoard({ name: "Gone by archive case board" });
  const deleted = boards.createBoard({ name: "Gone by delete case board" });
  boards.updateBoard(archived.id, { archived: true });
  try {
    remove(deleted.id);
  } catch (error) {
    return cannotRun(`deleting the empty board ${deleted.id} was refused: ${String((error as Error)?.message ?? error).split("\n")[0]}`);
  }
  if (boards.getBoard?.(deleted.id)) return cannotRun(`${deleted.id} still reads after its delete`);
  const deadline = Date.now() + 5000;
  const both = (asked: string[]) => asked.includes(archived.id) && asked.includes(deleted.id);
  while (!both(await forgotten()) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
  const asked = await forgotten();
  if (!asked.includes(archived.id)) return broken(`archiving ${archived.id} asked no --forget (asked for: [${asked.join(", ")}])`);
  if (!asked.includes(deleted.id)) {
    return broken(`deleting ${deleted.id} asked the dispatcher to forget nothing (--forget asked for: [${asked.join(", ")}]): a deleted board's own number of fixers stays in cards.toml`);
  }
  return held(`archiving ${archived.id} and deleting ${deleted.id} each asked card config --board <id> --forget`);
});
