// protects: server/modules/self-hosted/lean-context.ts
// writes: none
// deleteLeanStore (lean-context-mode, interface D): a deleted chat's store is the service's to delete (DELETE /c/<chat>);
// only when nothing answers does the server unlink <chat>.sqlite, -wal and -shm itself, only for an id matching
// ^[A-Za-z0-9_-]{1,128}$, and never a directory. HOME points into the case's scratch folder while the module is loaded,
// so the store folder it unlinks in is the scratch one; the service is a listener of the case's own on 127.0.0.1.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const LEAN = path.join(ROOT, "server/modules/self-hosted/lean-context.ts");
const SUFFIXES = [".sqlite", ".sqlite-wal", ".sqlite-shm"];
const CHAT = "case-lean-store_A1";
const NEIGHBOUR = "case-lean-store_B2";
const DIR_CHAT = "case-lean-store_C3";
const LONG = "x".repeat(129);
const REFUSED_IDS = ["../victim", LONG, "", "a/b", "case.lean"];

const firstLine = (e: any) => String(e?.message ?? e).split("\n")[0].slice(0, 200);
async function settle(p: Promise<unknown>): Promise<string> {
  try { await p; return "resolved"; } catch (e) { return "rejected (" + firstLine(e) + ")"; }
}

runCase(async (t: any) => {
  if (!existsSync(LEAN)) return broken("lean-context.ts is not on disk: there is no deleteLeanStore");
  const home = await scratchDir(t, "lean-store-delete");
  const store = path.join(home, ".cloudcli", "lean");
  await mkdir(store, { recursive: true, mode: 0o700 });
  const files = (id: string) => SUFFIXES.map((s) => path.join(store, id + s));
  const plant = (p: string) => writeFile(p, "case\n");
  for (const f of [...files(CHAT), ...files(NEIGHBOUR)]) await plant(f);
  const longFile = path.join(store, LONG + ".sqlite");
  await plant(longFile);
  const victim = path.join(home, ".cloudcli", "victim.sqlite");
  await plant(victim);
  const inside = path.join(store, DIR_CHAT + ".sqlite", "inside");
  await mkdir(path.dirname(inside));
  await plant(inside);

  const answer = { status: 204 };
  const heard: string[] = [];
  const server = http.createServer((req, res) => {
    heard.push(`${req.method} ${req.url}`);
    req.resume();
    res.statusCode = answer.status;
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as any).port;
  const close = () => new Promise<void>((resolve) => { (server as any).closeAllConnections?.(); server.close(() => resolve()); });

  const realHome = process.env.HOME;
  process.env.HOME = home;
  process.env.LEAN_CONTEXT_URL = `http://127.0.0.1:${port}`;
  let mod: any;
  try { mod = await import(pathToFileURL(LEAN).href); }
  catch (e) { await close(); return cannotRun("lean-context.ts would not load: " + firstLine(e)); }
  finally { process.env.HOME = realHome; }
  if (typeof mod.deleteLeanStore !== "function") { await close(); return broken("lean-context.ts exports no deleteLeanStore"); }

  const present = (p: string) => existsSync(p);
  const wrong: string[] = [];
  try {
    const answered = await settle(mod.deleteLeanStore(CHAT));
    if (answered !== "resolved") wrong.push("with the service answering 204 the delete " + answered);
    if (!heard.includes(`DELETE /c/${CHAT}`)) wrong.push(`the service heard ${JSON.stringify(heard)}, not DELETE /c/${CHAT}`);
    if (!files(CHAT).every(present)) wrong.push("with the service answering, the server unlinked the store files itself");
    const before = heard.length;
    for (const id of REFUSED_IDS) await settle(mod.deleteLeanStore(id));
    if (heard.length !== before) wrong.push("an id outside the pattern was sent to the service: " + JSON.stringify(heard.slice(before)));
    answer.status = 500;
    const failed = await settle(mod.deleteLeanStore(CHAT));
    if (failed === "resolved") wrong.push("a 500 from the service resolved as though the store were gone");
    if (!files(CHAT).every(present)) wrong.push("after the service's 500 the server unlinked the store files");
  } finally {
    await close();
  }

  const silent = await settle(mod.deleteLeanStore(CHAT));
  if (silent !== "resolved") wrong.push("with nothing answering the delete " + silent);
  const left = files(CHAT).filter(present).map((f) => path.basename(f));
  if (left.length) wrong.push("with nothing answering these stayed: " + left.join(", "));
  if (!files(NEIGHBOUR).every(present)) wrong.push("the neighbour chat's store files were touched");
  const twice = await settle(mod.deleteLeanStore(CHAT));
  if (twice !== "resolved") wrong.push("deleting a store already gone " + twice);
  for (const id of REFUSED_IDS) await settle(mod.deleteLeanStore(id));
  if (!present(victim)) wrong.push("deleteLeanStore('../victim') unlinked a file outside the store folder");
  if (!present(longFile)) wrong.push("a 129-character id's store file was unlinked");
  await settle(mod.deleteLeanStore(DIR_CHAT));
  if (!present(inside)) wrong.push("a directory named like a store file was removed");
  if (wrong.length) return broken(wrong.join("; "));
  return held("the answering service heard DELETE /c/" + CHAT + " and the server unlinked nothing; a 500 rejected and left the files; with nothing answering exactly the three files went, the neighbour, the directory and the out-of-pattern files stayed, and no refused id was ever sent");
});