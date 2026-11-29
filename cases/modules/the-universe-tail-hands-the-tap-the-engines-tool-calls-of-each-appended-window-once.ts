// protects: server/modules/universe/universe-transcript-tail.ts, server/modules/transcript-engine/index.ts, server/modules/transcript-engine/transcript-engine.types.ts, rust/transcript-engine/src/tail.rs
// writes: none
// The live tail asks the engine for each appended window (rust-transcript-readers-rest, seam 5) and hands the tap
// onCalls(file, calls): the tool calls of the complete lines of each answered window, once, in line then block order,
// when there are any. A transcript older than the tail starts where the feed last knew it, so its history is never handed;
// a lookalike's replayed calls never are; a half-flushed line waits whole for the event that completes it; the tail never
// hands lines (onLine) any more. Told by hand over a scratch root, through the real door and engine.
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

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const r = await rig(t, "tail-hands-calls");
  if (typeof r === "string") return broken(r);
  const file = path.join(r.root, "-scratch", "aaaaaaaa-0000-4000-8000-000000000001.jsonl");
  const editInput = { file_path: "/tmp/naïve ✓.txt", old_string: "a", new_string: "b" };
  const writeInput = { file_path: "/tmp/w.txt", content: "w" };
  r.seed(file, turn("assistant", "assistant", [use("g", "Glob", { pattern: "*" })]));
  const write = turn("assistant", "assistant", [use("w", "Write", writeInput)]);
  const wrong: string[] = [];

  r.append(file, turn("assistant", "assistant", [{ type: "text", text: "hi" }, use("e", "Edit", editInput)]) +
    turn("api-request-blob", "assistant", [use("x", "Bash", { command: "replayed" })]) +
    turn("assistant", "assistant", [{ type: "text", text: "only words" }]) +
    write.slice(0, 40));
  await until(() => r.handed.length >= 1 || r.lines.length > 0, 15000);
  await sleep(300);
  if (r.lines.length) return broken("the tail handed " + r.lines.length + " lines to onLine and " + r.handed.length + " answers to onCalls: it still reads the lines itself");
  if (!same(r.handed, [{ file, calls: [{ name: "Edit", input: editInput }] }])) wrong.push("the first window handed " + JSON.stringify(r.handed) + " where only the Edit was due");

  r.append(file, write.slice(40));
  await until(() => r.handed.length >= 2, 10000);
  await sleep(200);
  if (!same(r.handed.slice(1), [{ file, calls: [{ name: "Write", input: writeInput }] }])) wrong.push("completing the half line handed " + JSON.stringify(r.handed.slice(1)) + " where the Write, once, was due");

  const before = r.handed.length;
  r.append(file, turn("assistant", "assistant", [{ type: "text", text: "no calls here" }]));
  await sleep(800);
  if (r.handed.length !== before) wrong.push("a window with no tool call handed " + JSON.stringify(r.handed.slice(before)));

  r.append(file, turn("assistant", "assistant", [use("r", "Read")]) + turn("assistant", "assistant", [use("p", "Grep", { pattern: "x" }), use("b", "Bash", { command: "ls" })]));
  await until(() => r.handed.length >= before + 1, 10000);
  await sleep(200);
  if (!same(r.handed.slice(before), [{ file, calls: [{ name: "Read" }, { name: "Grep", input: { pattern: "x" } }, { name: "Bash", input: { command: "ls" } }] }])) {
    wrong.push("two lines in one window handed " + JSON.stringify(r.handed.slice(before)) + " where one onCalls of Read, Grep, Bash was due");
  }
  if (r.errors.length) wrong.push("the tail logged: " + r.errors.join(" | "));
  if (wrong.length) return broken(wrong.join("; "));
  return held("four told windows handed onCalls [Edit], then [Write] once its half line completed, nothing for a window of words, then [Read, Grep, Bash] in one call; the history's Glob and the lookalike's Bash were never handed; onLine was never called and nothing was logged");
});
