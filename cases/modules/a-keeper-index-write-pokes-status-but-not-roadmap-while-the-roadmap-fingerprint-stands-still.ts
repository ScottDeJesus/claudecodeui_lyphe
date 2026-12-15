// protects: server/shared/dispatcher-store-watch.service.ts, server/shared/dispatcher-board-gate.service.ts, server/index.ts
// writes: none
//
// Card b-157-c-1880: the keeper's index (status/index.json) lands 2 to 5 times a minute and each landing re-ran
// 'dispatcher roadmap show --json' (0.7 s CPU, 1 MB) for a document identical to the last. The cure gates the roadmap's
// keeper, daemon.lock/wake.sock and store pokes on a cheap fingerprint ('dispatcher roadmap-fingerprint'), as the board gate
// gates the store lanes; the status lane's keeper poke stays ungated. Built over a scratch DISPATCHER_HOME: the fingerprint
// reader is handed in as readRoadmapFingerprint (its reading carries the same string in version, value and fingerprint, so
// whichever field the gate compares, it stands still). Three index.json renames a second apart must poke status 3 times and
// roadmap at most once; then the fingerprint moves and daemon.lock is stamped, and the next rename must poke the
// roadmap; when the handed-in reader was asked, an unknown reading must let the next rename through too. The signed-in app is
// opened at 1440x900 and 390x844 and must draw its frame at each. Nothing of the operator's is read or written.
import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { withPage } from "../lib/app.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const WATCH = new URL("../../server/shared/dispatcher-store-watch.service.ts", import.meta.url).href;
const KEPT_DIR = "status";
const KEPT_INDEX = "index.json";
const LOCK = "daemon.lock";
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

runCase(async (t: any) => {
  const scratch: string = await scratchDir(t, "roadmap-gate");
  const home = path.join(scratch, "dispatcher");
  const accounts = path.join(scratch, "claude_account");
  for (const dir of [home, path.join(home, KEPT_DIR), accounts, path.join(scratch, "run")]) fs.mkdirSync(dir, { recursive: true });
  for (const file of [path.join(home, "dispatcher.db"), path.join(home, "dispatcher.db-wal"), path.join(home, LOCK)]) fs.writeFileSync(file, "");
  const index = path.join(home, KEPT_DIR, KEPT_INDEX);
  fs.writeFileSync(index, "{}");
  const env = { HOME: process.env.HOME ?? "", PATH: process.env.PATH ?? "", DISPATCHER_HOME: home, PLAN_RUNNER_CLAUDE_ACCOUNT_HOME: accounts, XDG_RUNTIME_DIR: path.join(scratch, "run") };
  let n = 0;
  const land = () => { const tmp = index + "." + (++n) + ".tmp"; fs.writeFileSync(tmp, JSON.stringify({ n })); fs.renameSync(tmp, index); };

  let fp: string | null = "fp-1";
  let fpReads = 0;
  const { createDispatcherStoreWatch } = await import(WATCH);
  const errors: string[] = [];
  const watch = createDispatcherStoreWatch({
    logError: (message: string) => errors.push(message),
    readLaneStamps: async () => ({ ok: true, version: { board: 7, rnd: 7, arete: 7, housekeeping: 7 } }),
    readRoadmapFingerprint: async () => { fpReads += 1; return fp === null ? { ok: false, error: "unknown" } : { ok: true, version: fp, value: fp, fingerprint: fp }; },
    env,
  } as any);
  const status: number[] = [];
  const roadmap: number[] = [];
  watch.attach("status", () => status.push(Date.now()));
  watch.attach("roadmap", () => roadmap.push(Date.now()));
  watch.start();
  t.defer(() => watch.stop());
  await sleep(800);
  status.length = 0;
  roadmap.length = 0;

  for (let i = 0; i < 3; i += 1) { land(); await sleep(1000); }
  await sleep(400);
  const steady = { status: status.length, roadmap: roadmap.length };
  const wrong: string[] = [];
  if (steady.status < 3) wrong.push("three keeper index renames a second apart poked status " + steady.status + " time(s), not 3: the status lane's keeper poke must stay ungated");
  if (steady.roadmap > 1) wrong.push("with a roadmap fingerprint that never moves, three keeper index renames poked roadmap " + steady.roadmap + " time(s), not at most 1 (fingerprint reads " + fpReads + ")");

  fp = "fp-2";
  const stamp = new Date(Date.now() + 5000);
  fs.utimesSync(path.join(home, LOCK), stamp, stamp);
  await sleep(1000);
  const beforeMove = roadmap.length;
  land();
  await sleep(1400);
  const moved = roadmap.length - steady.roadmap;
  if (moved < 1) wrong.push("after the fingerprint moved (and " + LOCK + " was stamped) the roadmap lane was never poked again");

  let unknown = "not judged: the handed-in reader was never asked";
  if (fpReads > 0) {
    fp = null;
    await sleep(600);
    const before = roadmap.length;
    land();
    await sleep(1400);
    const through = roadmap.length - before;
    unknown = "an unknown reading let " + through + " poke(s) through";
    if (through < 1) wrong.push("an unknown fingerprint reading did not count as moved: the next keeper write poked no roadmap");
  }

  const page = await withPage(t, { viewport: SIZES[0] });
  for (const viewport of SIZES) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(400);
    const drawn = await page.evaluate(() => (document.querySelector("#root")?.childElementCount || 0) + ":" + document.body.innerText.trim().length);
    const [kids, text] = drawn.split(":").map(Number);
    if (!kids || !text) wrong.push("at " + viewport.width + "x" + viewport.height + " the signed-in app draws no frame (" + drawn + ")");
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held("three keeper writes: status " + steady.status + ", roadmap " + steady.roadmap + "; a moved fingerprint poked roadmap " + moved + " (" + beforeMove + " before); " + unknown + "; the app draws at 1440x900 and 390x844");
});
