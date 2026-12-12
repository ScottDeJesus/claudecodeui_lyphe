// protects: server/modules/providers/services/transcript-feed.service.ts, server/modules/providers/services/provider-root-watcher.ts, server/modules/providers/services/sessions-watcher.service.ts
// writes: none
// A regular transcript the feed holds, replaced by a symlink renamed over it: the watcher reports an event for the path,
// and a feed that trusted stats taken through the link would publish the outside file's size. The feed admits a path
// only on its own lstat's isFile(): no add or change may follow the swap. Wired through watchProviderRoot, the door the
// sessions watcher arms every provider root with.
import fs from "node:fs";
import path from "node:path";
import { runCase, held, broken } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const FEED = "../../server/modules/providers/services/transcript-feed.service.ts";
const WATCHER = "../../server/modules/providers/services/provider-root-watcher.ts";
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  let mod: any;
  let watch: any;
  try { mod = await import(FEED); } catch (error: any) { return broken("transcript-feed.service.ts would not load: " + String(error?.message ?? error).split("\n")[0]); }
  try { watch = await import(WATCHER); } catch (error: any) { return broken("provider-root-watcher.ts would not load: " + String(error?.message ?? error).split("\n")[0]); }
  if (typeof mod.createTranscriptFeed !== "function") return broken("transcript-feed.service.ts exports no createTranscriptFeed");
  if (typeof watch.watchProviderRoot !== "function") return broken("provider-root-watcher.ts exports no watchProviderRoot");
  const dir: string = await scratchDir(t, "transcript-feed-symlink-swap");
  const root = path.join(dir, "root", "proj");
  const outside = path.join(dir, "outside");
  fs.mkdirSync(root, { recursive: true });
  fs.mkdirSync(outside);
  const real = path.join(root, "real.jsonl");
  const other = path.join(outside, "other.jsonl");
  fs.writeFileSync(real, "{\"a\":1}\n");
  fs.writeFileSync(other, "0123456789012345678901234567890123456789\n");

  const events: Array<{ kind: string; size: number; previousSize: number | null }> = [];
  const watcherSaw: string[] = [];
  const watcherErrors: string[] = [];
  const feed = mod.createTranscriptFeed({ settleMs: 250, lstat: (p: string) => fs.promises.lstat(p), logError: () => {} });
  t.defer(() => feed.close());
  feed.subscribe((e: any) => { if (e.filePath === real) events.push({ kind: e.kind, size: e.size, previousSize: e.previousSize }); });

  const reporter = {
    seen: (provider: string, p: string, s?: fs.Stats) => feed.seen(provider, p, s),
    report: (kind: string, provider: string, p: string, s?: fs.Stats) => { if (p === real) watcherSaw.push(kind); feed.report(kind, provider, p, s); },
  };
  const subscription = await watch.watchProviderRoot("claude", path.join(dir, "root"), reporter, (e: unknown) => watcherErrors.push(String(e)));
  t.defer(() => subscription.unsubscribe());
  await sleep(300);

  const tmpLink = path.join(root, "swap-link");
  fs.symlinkSync(other, tmpLink);
  fs.renameSync(tmpLink, real);                       // real.jsonl is now a link to a file outside the root
  await sleep(800);
  fs.appendFileSync(other, "MORE-OUTSIDE-BYTES\n");
  await sleep(800);

  if (watcherErrors.length) return broken("the watcher reported errors: " + JSON.stringify(watcherErrors));
  const published = events.filter((e) => e.kind === "add" || e.kind === "change");
  if (published.length) return broken("after a symlink was renamed over real.jsonl the feed published " + JSON.stringify(published) + " (the outside file is 41, then 60 bytes); the watcher reported " + JSON.stringify(watcherSaw));
  if (!watcherSaw.length) return broken("the watcher reported nothing for real.jsonl after the swap, so the case judged nothing (heard " + JSON.stringify(events) + ")");
  return held("the watcher reported " + JSON.stringify(watcherSaw) + " for the swapped path and the feed published no add or change for it (heard " + JSON.stringify(events) + ")");
});
