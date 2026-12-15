// protects: server/modules/self-hosted/lean-store-cleanup.ts, server/modules/self-hosted/lean-context.ts, server/index.ts
// writes: none
// A deleted chat's lean store goes with it (lean-context-mode, interface D): the cleanup rides the table's own announcement
// (onSessionsDeleted), which is synchronous, so each store's DELETE /c/<chat> runs on unawaited and a failed one is logged.
// The lean service is a stand-in listener of the case's own on 127.0.0.1 (LEAN_CONTEXT_URL); HOME and DATABASE_PATH point
// into the case's scratch folder, so no real store and no real database is met.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const CLEANUP = path.join(ROOT, "server/modules/self-hosted/lean-store-cleanup.ts");
const DELETION = path.join(ROOT, "server/modules/database/repositories/session-deletion.ts");
const BARREL = path.join(ROOT, "server/modules/database/index.ts");
const ENTRY = path.join(ROOT, "server/index.ts");
const KEPT = "case-lean-cleanup_ok1";
const FAILS = "case-lean-cleanup_500";
const ANSWER_AFTER_MS = 400;

const firstLine = (e: any) => String(e?.message ?? e).split("\n")[0].slice(0, 200);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

runCase(async (t: any) => {
  if (!existsSync(CLEANUP)) return broken("lean-store-cleanup.ts is not on disk: nothing deletes a deleted chat's lean store");
  const dir = await scratchDir(t, "lean-store-cleanup");
  const heard: { line: string; at: number }[] = [];
  const server = http.createServer((req, res) => {
    heard.push({ line: `${req.method} ${req.url}`, at: performance.now() });
    req.resume();
    setTimeout(() => { res.statusCode = String(req.url).endsWith(FAILS) ? 500 : 204; res.end(); }, ANSWER_AFTER_MS);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as any).port;
  const close = () => new Promise<void>((resolve) => { (server as any).closeAllConnections?.(); server.close(() => resolve()); });

  const realHome = process.env.HOME;
  process.env.HOME = dir;
  process.env.DATABASE_PATH = path.join(dir, "auth.db");
  process.env.LEAN_CONTEXT_URL = `http://127.0.0.1:${port}`;
  let repo: any;
  let barrel: any;
  let cleanup: any;
  try {
    repo = await import(pathToFileURL(DELETION).href);
    barrel = await import(pathToFileURL(BARREL).href);
    cleanup = await import(pathToFileURL(CLEANUP).href);
  } catch (e) {
    await close();
    return cannotRun("the cleanup or the database barrel would not load: " + firstLine(e));
  } finally {
    process.env.HOME = realHome;
  }
  if (typeof cleanup.startLeanStoreCleanup !== "function") { await close(); return broken("lean-store-cleanup.ts exports no startLeanStoreCleanup"); }
  if (typeof repo.announceSessionsDeleted !== "function") { await close(); return cannotRun("session-deletion.ts exports no announceSessionsDeleted to announce through"); }
  if (barrel.onSessionsDeleted !== repo.onSessionsDeleted) { await close(); return cannotRun("the barrel's onSessionsDeleted is a second copy of the repository's: an announcement here would reach no subscriber"); }

  const logged: string[] = [];
  const realError = console.error;
  const realWarn = console.warn;
  const capture = (...args: unknown[]) => { logged.push(args.map((a) => (a instanceof Error ? a.message : String(a))).join(" ")); };
  console.error = capture;
  console.warn = capture;
  let unhandled = 0;
  process.on("unhandledRejection", () => { unhandled += 1; });
  let took = 0;
  try {
    cleanup.startLeanStoreCleanup();
    const started = performance.now();
    repo.announceSessionsDeleted([KEPT, FAILS]);
    took = performance.now() - started;
    for (let i = 0; i < 50 && heard.length < 2; i++) await sleep(100);
    await sleep(ANSWER_AFTER_MS + 600);
  } finally {
    console.error = realError;
    console.warn = realWarn;
    await close();
  }

  const wrong: string[] = [];
  const lines = heard.map((h) => h.line);
  for (const id of [KEPT, FAILS]) if (!lines.includes(`DELETE /c/${id}`)) wrong.push(`the service never heard DELETE /c/${id} (heard ${JSON.stringify(lines)})`);
  if (took > ANSWER_AFTER_MS / 2) wrong.push(`the announcement held its caller ${Math.round(took)} ms`);
  const gap = heard.length >= 2 ? Math.abs(heard[1].at - heard[0].at) : 0;
  if (gap >= ANSWER_AFTER_MS * 0.75) wrong.push(`the second DELETE waited ${Math.round(gap)} ms for the first one's answer`);
  if (!logged.some((l) => l.includes(FAILS) || /lean/i.test(l))) wrong.push(`the 500 for ${FAILS} was logged nowhere`);
  if (unhandled) wrong.push(`${unhandled} unhandled rejection(s) from the cleanup`);
  const entry = await readFile(ENTRY, "utf8").catch(() => "");
  if (!/startLeanStoreCleanup\s*\(/.test(entry)) wrong.push("server/index.ts never calls startLeanStoreCleanup(): the cleanup is not started at boot");
  if (wrong.length) return broken(wrong.join("; "));
  return held(`the announcement returned in ${took.toFixed(1)} ms; the service heard ${lines.join(" and ")} ${Math.round(gap)} ms apart; the 500 was logged with no unhandled rejection; server/index.ts starts the cleanup`);
});