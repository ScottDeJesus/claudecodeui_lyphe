// protects: server/modules/universe/universe-transcript-tail.ts, server/modules/transcript-engine/index.ts, server/modules/transcript-engine/engine-resident.ts
// writes: none
// The live tail's two failures (rust-transcript-readers-rest, seam 5). A file the engine cannot read answers an error: the
// tail says so in one line per file and the offset stays, so the file is read from that byte once it can be. A window the
// engine could not answer at all (TRANSCRIPT_ENGINE_BIN names no binary, so the door rejects) is skipped: the tail moves to
// the size it was told, hands nothing, says so once until a window is answered again, and never replays the skipped calls
// (the tap is a live tail). The door reads TRANSCRIPT_ENGINE_BIN at each call; the case puts it back when it ends.
import fs from "node:fs";
import path from "node:path";
import { runCase, held, broken } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const TAIL = "../../server/modules/universe/universe-transcript-tail.ts";
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const firstLine = (error: unknown) => String((error as { message?: unknown })?.message ?? error).split("\n")[0];
const turn = (type: string, role: string, content: unknown) => JSON.stringify({ type, message: { role, content } }) + "\n";
const use = (id: string, name: string, input?: unknown) => (input === undefined ? { type: "tool_use", id, name } : { type: "tool_use", id, name, input });
const sorted = (value: any): any => Array.isArray(value) ? value.map(sorted)
  : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value;
const same = (a: unknown, b: unknown) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

async function until(done: () => boolean, ms: number): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (!done()) {
    if (Date.now() > deadline) return false;
    await sleep(25);
  }
  return true;
}

type Handed = { file: string; calls: unknown[] };

/** A tail over a scratch root, told by hand: what it hands, what it logs, and the door to tell it a file grew. */
async function rig(t: { defer: (cleanup: () => unknown) => void }, label: string) {
  let mod: any;
  try { mod = await import(TAIL); } catch (error) { return "universe-transcript-tail.ts would not load: " + firstLine(error); }
  if (typeof mod.createTranscriptTail !== "function") return "universe-transcript-tail.ts exports no createTranscriptTail";
  const dir: string = await scratchDir(t, label);
  const root = path.join(dir, "projects");
  fs.mkdirSync(path.join(root, "-scratch"), { recursive: true });
  const feed: { listener: ((event: unknown) => void) | null } = { listener: null };
  const handed: Handed[] = [];
  const lines: string[] = [];
  const errors: string[] = [];
  const tail = mod.createTranscriptTail({
    root,
    subscribe: (listener: (event: unknown) => void) => { feed.listener = listener; return () => { feed.listener = null; }; },
    onCalls: (file: string, calls: unknown[]) => { handed.push({ file, calls }); },
    onLine: (_file: string, line: string) => { lines.push(line); },
    logError: (message: string) => { errors.push(message); },
  });
  tail.start();
  t.defer(() => tail.stop());
  if (!feed.listener) return "start() did not subscribe to the feed";
  const sizes = new Map<string, number>();
  const tell = (file: string, size: number, previousSize: number | null) => feed.listener?.({ provider: "claude", kind: "change", filePath: file, size, previousSize });
  /** Appends text to file and tells the tail of the change, as the feed would. */
  const append = (file: string, text: string) => {
    const previousSize = sizes.get(file) ?? 0;
    fs.appendFileSync(file, text);
    const size = fs.statSync(file).size;
    sizes.set(file, size);
    tell(file, size, previousSize);
  };
  const seed = (file: string, text: string) => { fs.writeFileSync(file, text); sizes.set(file, fs.statSync(file).size); };
  return { dir, root, handed, lines, errors, tell, append, seed };
}

const ENV = "TRANSCRIPT_ENGINE_BIN";

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const original = process.env[ENV];
  const restore = () => { if (original === undefined) delete process.env[ENV]; else process.env[ENV] = original; };
  t.defer(restore);
  const r = await rig(t, "tail-engine-failures");
  if (typeof r === "string") return broken(r);
  const wrong: string[] = [];
  const editInput = { file_path: "/tmp/e.txt", old_string: "a", new_string: "b" };

  // 1. A file that cannot be read: one line, twice told; the offset stays at 0.
  const missing = path.join(r.root, "-scratch", "bbbbbbbb-0000-4000-8000-000000000002.jsonl");
  r.tell(missing, 4000, 0);
  await until(() => r.errors.length >= 1, 15000);
  r.tell(missing, 4000, 0);
  await sleep(600);
  if (r.errors.length !== 1 || !r.errors[0].includes("could not read the transcript at " + missing)) wrong.push("an unreadable file told twice logged " + JSON.stringify(r.errors) + " where one 'could not read the transcript at' line was due");
  fs.writeFileSync(missing, turn("assistant", "assistant", [use("e", "Edit", editInput)]));
  r.tell(missing, fs.statSync(missing).size, 4000);
  await until(() => r.handed.length >= 1 || r.lines.length > 0, 10000);
  await sleep(200);
  if (r.lines.length) return broken("the tail handed " + r.lines.length + " lines to onLine: it still reads the lines itself");
  if (!same(r.handed, [{ file: missing, calls: [{ name: "Edit", input: editInput }] }])) wrong.push("once the file existed it handed " + JSON.stringify(r.handed) + " where its Edit from byte 0 was due: the offset did not stay");

  // 2. The engine cannot answer: skipped, said once, never replayed.
  const file = path.join(r.root, "-scratch", "cccccccc-0000-4000-8000-000000000003.jsonl");
  r.seed(file, turn("assistant", "assistant", [use("g", "Glob", { pattern: "*" })]));
  const said = r.errors.length;
  const handedBefore = r.handed.length;
  process.env[ENV] = path.join(r.dir, "no-engine-here");
  r.append(file, turn("assistant", "assistant", [use("r", "Read", { file_path: "/tmp/r" })]));
  await until(() => r.errors.length > said, 10000);
  r.append(file, turn("assistant", "assistant", [use("p", "Grep", { pattern: "x" })]));
  await sleep(800);
  if (r.errors.length - said !== 1) wrong.push("two windows the engine could not answer logged " + (r.errors.length - said) + " lines where one was due: " + JSON.stringify(r.errors.slice(said)));
  if (r.handed.length !== handedBefore) wrong.push("windows the engine could not answer handed " + JSON.stringify(r.handed.slice(handedBefore)));
  restore();
  r.append(file, turn("assistant", "assistant", [use("w", "Write", { file_path: "/tmp/w" })]));
  await until(() => r.handed.length > handedBefore, 15000);
  await sleep(200);
  if (!same(r.handed.slice(handedBefore), [{ file, calls: [{ name: "Write", input: { file_path: "/tmp/w" } }] }])) wrong.push("the first answered window handed " + JSON.stringify(r.handed.slice(handedBefore)) + " where the Write alone was due (the skipped Read and Grep are never replayed)");
  const saidAgain = r.errors.length;
  process.env[ENV] = path.join(r.dir, "no-engine-here");
  r.append(file, turn("assistant", "assistant", [use("b", "Bash", { command: "ls" })]));
  await until(() => r.errors.length > saidAgain, 10000);
  await sleep(300);
  restore();
  if (r.errors.length - saidAgain !== 1) wrong.push("a refusal after an answered window logged " + (r.errors.length - saidAgain) + " lines where one was due");
  if (wrong.length) return broken(wrong.join("; "));
  return held("an unreadable file told twice logged one line and was read from byte 0 once it existed (its Edit handed); two windows the engine could not answer logged one line (" +
    firstLine(r.errors[said]).slice(0, 120) + ") and handed nothing; the next answered window handed only its Write; the next refusal logged one line again");
});
