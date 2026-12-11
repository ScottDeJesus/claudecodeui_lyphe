// protects: server/modules/providers/services/provider-root-watcher.ts, server/modules/providers/services/transcript-feed.service.ts
// writes: none
//
// The watcher lists every folder that arrives and reports its transcripts as adds, so that a folder parcel never watched
// is still heard. When parcel's root subscription also heard the file, the transcript is reported twice. The feed
// publishes 'add' each time, and the universe tail (universe-transcript-tail.ts) resets its offset to 0 on an add, so
// it reads the whole file again and pushes its tool calls twice. Through the real door and the real feed: ten new
// transcripts in freshly made folders are each published as 'add' exactly once.
import fs from "node:fs";
import path from "node:path";
import { runCase, held, broken } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const DOOR = "../../server/modules/providers/services/provider-root-watcher.ts";
const FEED = "../../server/modules/providers/services/transcript-feed.service.ts";
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  let door: any; let feedMod: any;
  try { door = await import(DOOR); feedMod = await import(FEED); } catch (error: any) { return broken("the watcher or the feed would not load: " + String(error?.message ?? error).split("\n")[0]); }
  if (typeof door.watchProviderRoot !== "function" || typeof feedMod.createTranscriptFeed !== "function") return broken("watchProviderRoot or createTranscriptFeed is not exported");
  const root = path.join(await scratchDir(t, "parcel-duplicate-add"), "projects");
  fs.mkdirSync(root, { recursive: true });
  const feed = feedMod.createTranscriptFeed({ settleMs: 250, lstat: (p: string) => fs.promises.lstat(p), logError: () => {} });
  t.defer(() => feed.close());
  const adds = new Map<string, number>();
  feed.subscribe((e: any) => { if (e.kind === "add") adds.set(path.relative(root, e.filePath), (adds.get(path.relative(root, e.filePath)) ?? 0) + 1); });
  const sub = await door.watchProviderRoot("claude", root, feed, () => {});
  t.defer(() => sub.unsubscribe());
  await sleep(400);
  const files: string[] = [];
  for (let i = 0; i < 5; i++) {
    const dir = path.join(root, "-new-project-" + i);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "sess-" + i + ".jsonl"), "{\"n\":1}\n");
    files.push(path.relative(root, path.join(dir, "sess-" + i + ".jsonl")));
  }
  for (let i = 0; i < 5; i++) {
    const dir = path.join(root, "-new-agents-" + i, "sess", "subagents");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "agent-1.jsonl"), "{\"n\":1}\n");
    files.push(path.relative(root, path.join(dir, "agent-1.jsonl")));
  }
  await sleep(2500);
  const twice = files.filter((f) => (adds.get(f) ?? 0) > 1);
  const never = files.filter((f) => !adds.has(f));
  if (twice.length) return broken(twice.length + " of 10 new transcripts were published as add more than once (e.g. " + twice[0] + " x" + adds.get(twice[0]) + "); the universe tail re-reads a file from byte 0 on each add" + (never.length ? "; " + never.length + " never published as add" : ""));
  return held("each of the 10 new transcripts was published as add at most once (" + (10 - never.length) + " as add, " + never.length + " first heard as a change)");
});