// The engine's status after a refusal its resident outlived (rust-transcript-readers-rest, seam 2): a call refused for
// a bad TRANSCRIPT_ENGINE_THREADS, or for a TRANSCRIPT_ENGINE_BIN that names no file, sets the status not ok without
// touching the running resident; once the setting is right again, the next call that same built resident answers sets
// the status ok at its version. No new resident starts for that answer, so no header can be what sets it.
//
// protects: server/modules/transcript-engine/
// writes: none

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DOOR = path.join(REPO, "server/modules/transcript-engine/index.ts");
const BUILT = path.join(REPO, "rust/target/release/transcript-engine");

runCase(async (t: any) => {
  if (!fs.existsSync(DOOR)) return broken("the door " + path.relative(REPO, DOOR) + " is not on disk");
  const built = spawnSync(BUILT, ["--version"], { encoding: "utf8", timeout: 30000 });
  const match = /^transcript-engine (\S+) protocol \d+$/.exec(String(built.stdout || "").trim());
  if (built.error || !match) return broken("no working engine at " + BUILT + ": npm run build:engine builds it");
  const version = match[1];
  const dir = await scratchDir(t, "engine-status-back");
  const transcript = path.join(dir, "t.jsonl");
  fs.writeFileSync(transcript, JSON.stringify({ type: "assistant", message: { id: "m1", usage: { input_tokens: 1, output_tokens: 1 } } }) + "\n");
  delete process.env.TRANSCRIPT_ENGINE_BIN;
  delete process.env.TRANSCRIPT_ENGINE_THREADS;
  for (const level of ["log", "info", "warn"] as const) (console as any)[level] = (...parts: unknown[]) => process.stderr.write(parts.map(String).join(" ") + "\n");
  let door: any;
  try {
    door = await import(pathToFileURL(DOOR).href);
  } catch (error: any) {
    return broken("the door would not load: " + String(error?.message ?? error).split("\n")[0]);
  }
  const seen: string[] = [];
  const answered = async (label: string) => {
    try {
      const rows = await door.readClaudeUsageRows(transcript);
      seen.push(label + ": " + rows.length + " row(s), ok=" + door.transcriptEngineStatus().ok);
      return true;
    } catch (error: any) {
      seen.push(label + ": " + error?.code + ", ok=" + door.transcriptEngineStatus().ok);
      return false;
    }
  };
  const status = () => door.transcriptEngineStatus();
  if (!(await answered("first call")) || !status().ok) return broken("on the built engine the status is " + JSON.stringify(status()) + " (" + seen.join(" | ") + ")");
  const wrong: string[] = [];
  const refusedThenBack = async (label: string, set: () => void, unset: () => void) => {
    set();
    if (await answered(label)) wrong.push(label + " was answered, not refused");
    if (status().ok) wrong.push("after the " + label + " refusal the status reads ok");
    unset();
    if (!(await answered(label + " put right"))) wrong.push("with " + label + " put right the call was refused");
    const back = status();
    if (!back.ok || back.version !== version) wrong.push("after the resident answered with " + label + " put right the status is " + JSON.stringify(back) + ", not ok at " + version);
  };
  await refusedThenBack("TRANSCRIPT_ENGINE_THREADS=0", () => { process.env.TRANSCRIPT_ENGINE_THREADS = "0"; }, () => { delete process.env.TRANSCRIPT_ENGINE_THREADS; });
  await refusedThenBack("a TRANSCRIPT_ENGINE_BIN naming no file", () => { process.env.TRANSCRIPT_ENGINE_BIN = path.join(dir, "no-such-engine"); }, () => { delete process.env.TRANSCRIPT_ENGINE_BIN; });
  if (wrong.length) return broken(wrong.join("; ") + " (" + seen.join(" | ") + ")");
  return held("a THREADS=0 and a missing-binary refusal each set the status not ok, and the next answer of the same built resident set it ok at " + version + " (" + seen.join(" | ") + ")");
});
