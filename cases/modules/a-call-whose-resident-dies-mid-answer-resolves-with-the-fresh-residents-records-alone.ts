// The resident's second send (rust-transcript-readers-rest, seam 2): a call whose resident writes part of its answer
// and then dies is sent once more to a fresh resident, and it resolves with that resident's records alone, so a usage
// read never counts a row twice. The stand-in is an sh script in scratch that speaks serve: its first resident writes
// one record of the request and exits 1; the next one answers it whole.
//
// protects: server/modules/transcript-engine/
// writes: none

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DOOR = path.join(REPO, "server/modules/transcript-engine/index.ts");
const HEADER = '{"engine":"transcript-engine","protocol":1,"verb":"serve","version":"0.2.0","verbs":["usage","titles"]}';
const ROW = (id: string) => JSON.stringify({ type: "assistant", message: { id, usage: { input_tokens: 1, output_tokens: 1 } } });
/** sh: the id of the request line the door wrote ({"id":n,...}). */
const READ_ID = "id=$(printf '%s' \"$line\" | sed 's/^{\"id\":\\([0-9]*\\).*/\\1/')";

runCase(async (t: any) => {
  if (!fs.existsSync(DOOR)) return broken("the door " + path.relative(REPO, DOOR) + " is not on disk");
  const dir = await scratchDir(t, "engine-second-send");
  delete process.env.TRANSCRIPT_ENGINE_THREADS;
  const lost = path.join(dir, "lost-once");
  const standIn = path.join(dir, "dies-mid-answer");
  fs.writeFileSync(standIn, [
    "#!/bin/sh",
    "printf '%s\\n' '" + HEADER + "'",
    "while IFS= read -r line; do",
    "  " + READ_ID,
    "  printf '%s\\n' '" + ROW("m1") + "'",
    "  if [ ! -e '" + lost + "' ]; then : > '" + lost + "'; echo 'case: lost after one record' >&2; exit 1; fi",
    "  printf '%s\\n' '" + ROW("m2") + "'",
    "  printf '[\"done\",%s]\\n' \"$id\"",
    "done",
  ].join("\n") + "\n", { mode: 0o755 });
  process.env.TRANSCRIPT_ENGINE_BIN = standIn;
  let door: any;
  try {
    door = await import(pathToFileURL(DOOR).href);
  } catch (error: any) {
    return broken("the door would not load: " + String(error?.message ?? error).split("\n")[0]);
  }
  const transcript = path.join(dir, "t.jsonl");
  fs.writeFileSync(transcript, ROW("m1") + "\n" + ROW("m2") + "\n");
  let rows: any[];
  try {
    rows = await door.readClaudeUsageRows(transcript);
  } catch (error: any) {
    return broken("the call whose resident died after one record was refused " + error?.code + ": " + String(error?.message).slice(0, 200));
  } finally {
    delete process.env.TRANSCRIPT_ENGINE_BIN;
  }
  if (!fs.existsSync(lost)) return broken("the stand-in's first resident never lost the request, so no second send was made");
  const ids = rows.map((row) => row?.message?.id);
  if (JSON.stringify(ids) !== JSON.stringify(["m1", "m2"])) {
    return broken("the call lost its first resident after one record and resolved with " + ids.length + " rows " + JSON.stringify(ids) +
      ", not the fresh resident's [\"m1\",\"m2\"]: the lost resident's partial answer was kept");
  }
  return held("the call lost its first resident after one record, was sent once more, and resolved with the fresh resident's rows [\"m1\",\"m2\"] alone");
});
