// protects: server/modules/dispatch-souls/run-document.service.ts, server/shared/utils.ts
// writes: none
//
// A joined review's findings (modular-pipelines--settings-row, phase 2): the reviewer of an also-<soul>-<n> stage leaves
// <slug>/<slug>-also-<soul>-<n>.md under pipeline-reviews, and the run-document reader answers it as it answers the
// round's own athena-<n> file. The case builds its own state root under the system temp folder, points
// DISPATCH_SOULS_STATE_DIR at it, and removes it.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MODULE = path.join(REPO, "server/modules/dispatch-souls/run-document.service.ts");
const PREFIX = path.join(os.tmpdir(), "athena-run-doc-");
const firstLine = (e: unknown): string => String((e as Error)?.message ?? e).split("\n")[0];

runCase(async () => {
  let mod: any;
  try { mod = await import(pathToFileURL(MODULE).href); }
  catch (e) { return cannotRun("run-document.service.ts would not load: " + firstLine(e)); }
  if (typeof mod.readRunDocument !== "function") return cannotRun("run-document.service.ts exports no readRunDocument");
  const root = mkdtempSync(PREFIX);
  const before = process.env.DISPATCH_SOULS_STATE_DIR;
  try {
    const souls = path.join(root, "dispatch-souls");
    mkdirSync(souls);
    const slug = "athena-case-joined";
    const dir = path.join(root, "pipeline-reviews", slug);
    mkdirSync(dir, { recursive: true });
    const joined = path.join(dir, slug + "-also-argus-1.md");
    const own = path.join(dir, slug + "-athena-1.md");
    const outside = path.join(root, slug + "-also-argus-1.md");
    writeFileSync(joined, "round 1, joined review by argus\n");
    writeFileSync(own, "round 1, review by athena\n");
    writeFileSync(outside, "outside both roots\n");
    process.env.DISPATCH_SOULS_STATE_DIR = souls;
    const wrong: string[] = [];
    if (mod.readRunDocument(joined) !== "round 1, joined review by argus\n") wrong.push("the also-argus-1 findings file read " + JSON.stringify(mod.readRunDocument(joined)));
    if (mod.readRunDocument(own) !== "round 1, review by athena\n") wrong.push("the athena-1 findings file read " + JSON.stringify(mod.readRunDocument(own)));
    if (mod.readRunDocument(outside) !== null) wrong.push("a .md outside both roots was read");
    if (wrong.length > 0) return broken(wrong.join("; "));
    return held("the also-argus-1 and athena-1 findings files read whole; a file outside both roots read null");
  } finally {
    if (before === undefined) delete process.env.DISPATCH_SOULS_STATE_DIR; else process.env.DISPATCH_SOULS_STATE_DIR = before;
    if (root.startsWith(PREFIX)) rmSync(root, { recursive: true, force: true });
  }
});
