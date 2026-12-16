// protects: server/modules/agent-launch/agent-launch.service.ts, server/modules/agent-launch/agent-launch.routes.ts, /home/lyphe/.claude/hooks/launch_table/profiles.py, /home/lyphe/.claude/hooks/launch_table/census.py
// writes: none
//
// PROFILES THROUGH THE REAL CLI, ON A SCRATCH TABLE. The agent-launch router runs the real `launch-table` through a wrapper that
// pins LAUNCH_TABLE_PATH to a copy of charters/launch.toml, so the profiles file lands beside the copy and no shim is built
// (a scratch table never regenerates). Save -> change hermes -> load must put the copy back byte for byte, with regen.ran false
// and the profile current again; an unknown name is a 400 with the CLI's sentence; delete empties the list. The operator's own
// launch.toml and launch_profiles.json are hashed before and after: they never move.

import { chmod, copyFile, readFile, writeFile } from "node:fs/promises";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REAL = path.join(os.homedir(), ".claude", "charters", "launch.toml");
const REAL_PROFILES = path.join(os.homedir(), ".claude", "charters", "launch_profiles.json");
const CLI = path.join(os.homedir(), ".claude", "scripts", "launch-table");
const hash = (p: string) => (fs.existsSync(p) ? crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex") : "absent");

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  if (!fs.existsSync(REAL) || !fs.existsSync(CLI)) return cannotRun("the real launch table or its CLI is not on this box");
  const folder = await scratchDir(t, "profile-real-cli");
  const table = path.join(folder, "launch.toml");
  await copyFile(REAL, table);
  const bin = path.join(folder, "launch-table");
  await writeFile(bin, `#!/bin/sh\nLAUNCH_TABLE_PATH=${JSON.stringify(table)} exec ${JSON.stringify(CLI)} "$@"\n`);
  await chmod(bin, 0o755);
  process.env.LAUNCH_TABLE_BIN = bin;
  const realBefore = [hash(REAL), hash(REAL_PROFILES)];
  const original = await readFile(table);

  let router: any;
  let express: any;
  try {
    express = (await import("express")).default;
    router = ((await import("../../server/modules/agent-launch/index.ts")) as any).createAgentLaunchModule().router;
  } catch (error) {
    return cannotRun(`the agent-launch module would not load: ${String((error as Error).message).split("\n")[0]}`);
  }
  const app = express();
  app.use(express.json());
  app.use("/api/agent-launch", router);
  const server: any = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  t.defer(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const origin = `http://127.0.0.1:${server.address().port}/api/agent-launch`;
  const send = async (method: string, route: string, body?: unknown) => {
    const response = await fetch(origin + route, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await response.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* keep text */ }
    return { status: response.status, json, text };
  };
  const wrong: string[] = [];
  const NAME = "Athena relay probe";

  const first = await send("GET", "/");
  if (first.status !== 200 || !first.json) return cannotRun(`the census did not read on the scratch table: ${first.status} ${first.text.slice(0, 100)}`);
  if ((first.json.profiles ?? []).length !== 0) wrong.push(`a scratch table starts with profiles ${JSON.stringify(first.json.profiles)}, not none`);
  const hermes = first.json.rows.find((r: any) => r.name === "hermes");
  const other = (first.json.choices.efforts as string[]).find((e) => e !== hermes?.effort);
  if (!hermes || !other) return cannotRun("the scratch census holds no hermes row or no second effort");

  const saved = await send("PUT", "/profiles", { name: NAME });
  const mine = (saved.json?.profiles ?? []).find((p: any) => p.name === NAME);
  if (saved.status !== 200 || !mine || mine.current !== true || saved.json?.regen !== null) wrong.push(`PUT /profiles answered ${saved.status} ${saved.text.slice(0, 120)}, not a census holding the profile with current true and regen null`);
  if (!fs.existsSync(path.join(folder, "launch_profiles.json"))) wrong.push("the profiles file did not land beside the scratch table");

  const set = await send("PUT", "/rows/hermes", { effort: other });
  const afterSet = (set.json?.profiles ?? []).find((p: any) => p.name === NAME);
  if (set.status !== 200 || !afterSet || afterSet.current !== false) wrong.push(`after hermes's effort moved the profile read ${JSON.stringify(afterSet)}, not current false`);
  if ((await readFile(table)).equals(original)) wrong.push("the scratch table did not change when hermes's effort did");

  const loaded = await send("POST", "/profiles/load", { name: NAME.toLowerCase() });
  const afterLoad = (loaded.json?.profiles ?? []).find((p: any) => p.name === NAME);
  if (loaded.status !== 200 || loaded.json?.regen?.ran !== false) wrong.push(`POST /profiles/load answered ${loaded.status} regen ${JSON.stringify(loaded.json?.regen)}, not regen.ran false`);
  if (!afterLoad || afterLoad.current !== true) wrong.push(`after the load the profile read ${JSON.stringify(afterLoad)}, not current true`);
  if (!(await readFile(table)).equals(original)) wrong.push("the load did not put the scratch table back byte for byte");

  const unknown = await send("POST", "/profiles/load", { name: "no such profile here" });
  if (unknown.status !== 400 || typeof unknown.json?.error !== "string" || !unknown.json.error.includes(NAME)) wrong.push(`a load of an unknown name answered ${unknown.status} ${unknown.text.slice(0, 120)}, not a 400 whose sentence lists ${NAME}`);

  const gone = await send("POST", "/profiles/delete", { name: NAME });
  if (gone.status !== 200 || (gone.json?.profiles ?? []).length !== 0) wrong.push(`POST /profiles/delete answered ${gone.status} ${JSON.stringify(gone.json?.profiles)}, not an empty list`);

  if (JSON.stringify([hash(REAL), hash(REAL_PROFILES)]) !== JSON.stringify(realBefore)) wrong.push("the operator's real launch.toml or launch_profiles.json moved");

  if (wrong.length > 0) return broken(wrong.join("; ").slice(0, 900));
  return held("on a scratch table the real CLI kept a current profile, saw hermes move it off current, loaded it back byte for byte with regen.ran false, refused an unknown name with the list, deleted it; the real files never moved");
});
