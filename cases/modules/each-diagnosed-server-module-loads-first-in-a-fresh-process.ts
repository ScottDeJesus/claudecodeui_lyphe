// protects: server/modules/kanban/kanban-attachments.service.ts, server/modules/cerberus/fix/fix-facts.ts, server/modules/providers/list/claude/session-host/node-readopt.ts, server/modules/scheduled-messages/services/scheduled-message-dispatcher.service.ts, server/modules/memory-intake/memory.service.ts
// writes: none
//
// Each diagnosed module loads as the FIRST module of a fresh process: with an import loop through it, its partners
// run before its own body, and a top-level read of its values there dies in the TDZ (kanban-attachments.service.ts
// first died on ATTACHMENT_MAX_BYTES). One fresh child per place, all at once, each over its own scratch
// DATABASE_PATH, importing nothing before the place. A child that does not print LOADED is BROKEN, naming the place
// and the error line it died on.

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");
const PLACES = [
  "server/modules/kanban/kanban-attachments.service.ts",
  "server/modules/cerberus/fix/fix-facts.ts",
  "server/modules/providers/list/claude/session-host/node-readopt.ts",
  "server/modules/scheduled-messages/services/scheduled-message-dispatcher.service.ts",
  "server/modules/memory-intake/memory.service.ts",
];
const CHILD_TIMEOUT_MS = 200000;

const childSource = (place: string) =>
  "const m = await import(" + JSON.stringify(pathToFileURL(path.join(REPO, place)).href) + ");\n"
  + "console.log('LOADED ' + Object.keys(m).length);\n"
  + "process.exit(0);\n";

function runChild(file: string, db: string): Promise<{ status: number | null; out: string; err: string; failure: string }> {
  return new Promise((resolve) => {
    let out = "";
    let err = "";
    let failure = "";
    const child = spawn("node", ["--import", "tsx", file], {
      cwd: REPO,
      env: { ...process.env, TSX_TSCONFIG_PATH: "server/tsconfig.json", DATABASE_PATH: db },
      timeout: CHILD_TIMEOUT_MS,
    });
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    child.on("error", (e) => { failure = e.message; });
    child.on("close", (status, signal) => resolve({ status, out, err, failure: failure || (signal ? "killed by " + signal : "") }));
  });
}

runCase(async (t: unknown) => {
  const dir = await scratchDir(t, "load-first");
  const results = await Promise.all(PLACES.map(async (place, i) => {
    const file = path.join(dir, "first-" + i + ".mjs");
    fs.writeFileSync(file, childSource(place));
    const run = await runChild(file, path.join(dir, "first-" + i + ".db"));
    const loaded = run.out.split("\n").find((l) => l.startsWith("LOADED "));
    if (loaded) return { place, ok: true, why: loaded.slice(7) + " exports" };
    const why = run.err.split("\n").find((l) => /Error|before initialization/.test(l))
      ?? ("exit " + run.status + (run.failure ? " " + run.failure : ""));
    return { place, ok: false, why: why.trim().slice(0, 200) };
  }));
  const failed = results.filter((r) => !r.ok);
  if (failed.length) return broken(failed.map((r) => r.place + " dies loaded first — " + r.why).join("; "));
  return held("each of the " + PLACES.length + " diagnosed modules loads first in a fresh process (" + results.map((r) => path.basename(r.place) + ": " + r.why).join(", ") + ")");
});
