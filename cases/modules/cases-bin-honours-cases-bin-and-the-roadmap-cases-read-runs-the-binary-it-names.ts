// The cases binary has one home on the server (test-suite-screen, seam B): casesBin (server/shared/cases-door.ts)
// answers the house's cases script unless CASES_BIN moves it, expanding a ~/ path, and the roadmap module composes its
// cases door from it, so CASES_BIN naming a stand-in makes GET /api/roadmap/cases run the stand-in and answer 502 with
// its sentence. (The kanban-dispatch module's half is the dashboard case's: a-dashboard-door-that-does-not-answer…)
//
// The module is built over a scratch auth database and never started, so its lane reads nothing; the router is
// mounted on a loopback port as the server mounts it.
//
// protects: server/shared/cases-door.ts, server/modules/roadmap/roadmap.module.ts, server/shared/utils.ts
// writes: none

import fs from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const CASES = path.join(os.homedir(), ".claude", "scripts", "cases");
const firstLine = (error: unknown): string => String((error as any)?.message ?? error).split("\n")[0].slice(0, 160);
const keysOf = (value: unknown): string => Object.keys(value as object).sort().join(",");
const MAX = 64 * 1024 * 1024;

import { scratchDir } from "../lib/scratch.mjs";

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  let door: any;
  try {
    door = await import("../../server/shared/cases-door.ts");
  } catch (error) {
    return broken("server/shared/cases-door.ts would not load: " + firstLine(error));
  }
  if (typeof door.casesBin !== "function") return broken("server/shared/cases-door.ts exports no casesBin");
  const home = os.homedir();
  const wrong: string[] = [];
  const asked: Array<[Record<string, string>, string]> = [
    [{}, path.join(home, ".claude", "scripts", "cases")],
    [{ CASES_BIN: "~/athena-elsewhere/cases" }, path.join(home, "athena-elsewhere", "cases")],
    [{ CASES_BIN: "/opt/athena-elsewhere/cases" }, "/opt/athena-elsewhere/cases"],
  ];
  for (const [env, want] of asked) {
    const got = door.casesBin(env);
    if (got !== want) wrong.push("casesBin(" + JSON.stringify(env) + ") answered " + got + ", not " + want);
  }

  const folder: string = await scratchDir(t, "cases-bin");
  const stub = path.join(folder, "stand-in-cases");
  fs.writeFileSync(stub, "#!/bin/sh\necho \"athena stand-in cases answered $1\" >&2\nexit 2\n", { mode: 0o755 });
  process.env.DATABASE_PATH = path.join(folder, "auth.db");
  process.env.KANBAN_ATTACHMENTS_ROOT = path.join(folder, "attachments");
  const { initializeDatabase } = await import("../../server/modules/database/index.ts");
  await initializeDatabase();
  const saved = process.env.CASES_BIN;
  process.env.CASES_BIN = stub;
  const { createRoadmapModule } = await import("../../server/modules/roadmap/index.ts");
  const module = createRoadmapModule({ attach: () => () => {} } as any);
  if (saved === undefined) delete process.env.CASES_BIN;
  else process.env.CASES_BIN = saved;
  const express = (await import("express")).default;
  const app = express();
  app.use(express.json());
  app.use("/api/roadmap", module.router);
  const server = await new Promise<import("node:http").Server>((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  let status = 0;
  let said = "";
  try {
    const { port } = server.address() as { port: number };
    const response = await fetch("http://127.0.0.1:" + port + "/api/roadmap/cases?feature=athena-probe-feature", { signal: AbortSignal.timeout(60000) });
    status = response.status;
    const text = await response.text();
    try {
      said = String(JSON.parse(text)?.error ?? text);
    } catch {
      said = text;
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    module.stop();
  }
  if (status !== 502 || !said.includes("athena stand-in cases answered list")) {
    wrong.push("with CASES_BIN naming a stand-in the roadmap's cases route answered " + status + " \"" + said.slice(0, 120) + "\"");
  }

  if (wrong.length > 0) return broken(wrong.join("; ").slice(0, 390));
  return held("casesBin answers the default, a ~/ path and an absolute path; the roadmap's cases route ran the stand-in: " + status + " \"" + said.slice(0, 90) + "\"");
});
