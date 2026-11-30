// protects: server/modules/followups/index.ts, server/modules/followups/followups.service.ts
// writes: none
//
// The followups service loads as the first module of a fresh process: its first import (chat-commands) leads back
// through the import graph to the followups barrel, so the barrel must read nothing of the service as it loads.
// Two fresh child processes over a scratch database, the card's own repro: service first, then barrel first; each
// must load, and the barrel's FOLLOWUP_TEXT_MAX must equal the service's TEXT_MAX, a positive number.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");
const BARREL = "server/modules/followups/index.ts";
const CHILD_TIMEOUT_MS = 150000;

const childSource = (first: string) => `
const db = await import('@/modules/database/index.js');
await db.initializeDatabase();
let service, barrel;
if (${JSON.stringify(first)} === 'service') {
  service = await import('@/modules/followups/followups.service.js');
  barrel = await import('@/modules/followups/index.js');
} else {
  barrel = await import('@/modules/followups/index.js');
  service = await import('@/modules/followups/followups.service.js');
}
console.log('LOADED ' + JSON.stringify({ textMax: service.TEXT_MAX, barrelMax: barrel.FOLLOWUP_TEXT_MAX }));
process.exit(0);
`;

runCase(async (t: unknown) => {
  const dir = await scratchDir(t, "followups-first");
  const seen: string[] = [];
  for (const first of ["service", "barrel"]) {
    const file = path.join(dir, first + "-first.mjs");
    fs.writeFileSync(file, childSource(first));
    const run = spawnSync("node", ["--import", "tsx", file], {
      cwd: REPO,
      env: { ...process.env, TSX_TSCONFIG_PATH: "server/tsconfig.json", DATABASE_PATH: path.join(dir, first + ".db") },
      encoding: "utf8",
      timeout: CHILD_TIMEOUT_MS,
    });
    const out = String(run.stdout ?? "");
    const err = String(run.stderr ?? "");
    const loaded = out.split("\n").find((l) => l.startsWith("LOADED "));
    if (!loaded) {
      const why = err.split("\n").find((l) => /Error|before initialization/.test(l)) ?? ("exit " + run.status + (run.error ? " " + run.error.message : ""));
      return broken(BARREL + ": a fresh process loading the " + first + " first dies — " + why.trim().slice(0, 240));
    }
    const { textMax, barrelMax } = JSON.parse(loaded.slice("LOADED ".length));
    if (typeof textMax !== "number" || textMax <= 0) return broken("server/modules/followups/followups.service.ts: TEXT_MAX reads " + JSON.stringify(textMax) + " (" + first + " first), not a positive number");
    if (barrelMax !== textMax) return broken(BARREL + ": FOLLOWUP_TEXT_MAX reads " + JSON.stringify(barrelMax) + " where TEXT_MAX is " + textMax + " (" + first + " first)");
    seen.push(first + " first: " + textMax);
  }
  return held("service first and barrel first both load; FOLLOWUP_TEXT_MAX equals TEXT_MAX (" + seen.join(", ") + ")");
});
