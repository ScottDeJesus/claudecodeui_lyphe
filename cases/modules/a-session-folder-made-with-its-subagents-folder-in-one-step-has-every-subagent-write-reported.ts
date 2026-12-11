// protects: server/modules/providers/services/provider-root-watcher.ts, server/modules/providers/services/sessions-watcher.service.ts
// writes: none
//
// Claude Code makes a session's subagents/ folder and writes its first agent transcript in one breath. @parcel/watcher adds
// an inotify watch to a new directory only after it hears of it, so a folder made inside a folder that was itself just made
// can be missed for good: neither its first write nor any later append is reported. Through the real door
// (watchProviderRoot), ten <session>/subagents/agent-1.jsonl made with mkdir -p and written at once must each be heard for
// the first write and for an append 1.5 s later. The app still draws at 1440x900 and 390x844 against the live server.
import fs from "node:fs";
import path from "node:path";
import { runCase, held, broken, cannotRun } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";
import { webWalk } from "../lib/web_walk.mjs";

const DOOR = "../../server/modules/providers/services/provider-root-watcher.ts";
const SIZES = [[1440, 900], [390, 844]];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const look = `async ({page}) => { return page.evaluate(() => ({ probe: 'new-subagents-page', w: innerWidth, h: innerHeight,
  ready: document.readyState, text: document.body.innerText.trim().length })); }`;

function readings(stdout: string) {
  const found: any[] = [];
  const walkIn = (v: any) => { if (v === null || typeof v !== "object") return; if (v.probe === "new-subagents-page") { found.push(v); return; } for (const inner of Object.values(v)) walkIn(inner); };
  for (const line of String(stdout).split("\n")) { try { walkIn(JSON.parse(line)); } catch { continue; } }
  return found;
}

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  let mod: any;
  try { mod = await import(DOOR); } catch (error: any) { return broken("provider-root-watcher.ts would not load: " + String(error?.message ?? error).split("\n")[0]); }
  if (typeof mod.watchProviderRoot !== "function") return broken("provider-root-watcher.ts exports no watchProviderRoot");
  const root = path.join(await scratchDir(t, "parcel-new-subagents"), "projects");
  fs.mkdirSync(path.join(root, "proj"), { recursive: true });
  let phase = 1;
  const heard = new Map<string, string[]>();
  const errors: string[] = [];
  const feed = { seen() {}, report(kind: string, _p: string, filePath: string) { const key = path.relative(root, filePath); heard.set(key, [...(heard.get(key) ?? []), kind + phase]); } };
  const sub = await mod.watchProviderRoot("claude", root, feed, (e: unknown) => errors.push(String(e)));
  t.defer(() => sub.unsubscribe());
  await sleep(400);
  const files: string[] = [];
  for (let i = 0; i < 10; i++) {
    const dir = path.join(root, "proj", "sess-" + i, "subagents");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "agent-1.jsonl"), "{\"n\":1}\n");
    files.push(path.relative(root, path.join(dir, "agent-1.jsonl")));
  }
  await sleep(1500);
  phase = 2;
  for (const f of files) fs.appendFileSync(path.join(root, f), "{\"n\":2}\n");
  await sleep(1500);
  const firstMissed = files.filter((f) => !(heard.get(f) ?? []).some((k) => k.endsWith("1")));
  const appendMissed = files.filter((f) => !(heard.get(f) ?? []).some((k) => k.endsWith("2")));

  const seen: string[] = [];
  const wrong: string[] = [];
  for (const [w, h] of SIZES) {
    const walk = { app: "cloudcli", sizes: [{ width: w, height: h }], steps: [{ open: "home" }, { wait: 1500 }, { step: "look", run: look }] };
    const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), timeoutMs: 130000 });
    const got = readings(ran.stdout).find((r) => r.w === w) ?? readings(ran.stdout)[0];
    if (!got) return cannotRun("the walk at " + w + "x" + h + " gave no reading (exit " + ran.status + ")");
    if (got.w !== w || got.h !== h) return cannotRun("the walk drew at " + got.w + "x" + got.h + ", not " + w + "x" + h);
    if (got.ready !== "complete" || got.text === 0) wrong.push("the app did not draw at " + w + "x" + h);
    else seen.push(w + "x" + h);
  }
  if (firstMissed.length || appendMissed.length) wrong.unshift("of 10 subagents/agent-1.jsonl made with mkdir -p and written at once, " + firstMissed.length + " first writes and " + appendMissed.length + " appends 1.5 s later were never reported (e.g. " + (appendMissed[0] ?? firstMissed[0]) + " heard " + JSON.stringify(heard.get(appendMissed[0] ?? firstMissed[0]) ?? []) + ")" + (errors.length ? "; errors " + errors.join(" | ").slice(0, 200) : ""));
  if (wrong.length) return broken(wrong.join("; "));
  return held("all 10 fresh subagents transcripts were heard for their first write and their append; the app drew at " + seen.join(" and "));
});