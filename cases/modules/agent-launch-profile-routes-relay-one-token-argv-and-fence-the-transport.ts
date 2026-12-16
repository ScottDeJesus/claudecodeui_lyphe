// protects: server/modules/agent-launch/agent-launch.service.ts, server/modules/agent-launch/agent-launch.routes.ts, server/modules/agent-launch/agent-launch.module.ts
// writes: none
//
// THE RELAY'S THREE PROFILE ROUTES (agent-chain-profiles seam 3). The service owns the argv: `profile save --name=<name>`
// (plus `--replace` only when true), `profile load --name=<name>`, `profile delete --name=<name>`, the name always ONE token
// glued to `--name=` so a name that begins with a dash is still a value. The route holds only a transport fence (a string of
// 1 to 200 characters, no control character; `replace` a boolean; no stray key); the naming rule is the CLI's, whose census
// or `{error}` the route carries untouched. The CLI is a stand-in (LAUNCH_TABLE_BIN) recording each argv; nothing real is written.

import { chmod, readFile, writeFile } from "node:fs/promises";
import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const CENSUS = {
  file: "/scratch/launch.toml", state: "ok", problems: [], defaults: {}, choices: { models: ["opus"], efforts: ["high"] }, rows: [],
  profiles: [{ name: "Night shift", saved_at: "2026-12-15T22:41:07Z", current: true }], profiles_problem: null,
};
const REFUSAL = "no profile is kept as 'nope'; the profiles kept are: Night shift";

const STAND_IN = `#!/usr/bin/env node
const fs = require("node:fs"); const path = require("node:path");
const home = path.dirname(process.argv[1]); const argv = process.argv.slice(2);
fs.appendFileSync(path.join(home, "calls.jsonl"), JSON.stringify(argv) + "\\n");
if (argv[0] === "profile" && argv[1] === "load" && argv[2] === "--name=nope") { console.log(JSON.stringify({ error: ${JSON.stringify(REFUSAL)} })); process.exit(2); }
console.log(fs.readFileSync(path.join(home, "census.json"), "utf8"));
`;

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const folder = await scratchDir(t, "profile-relay");
  const bin = path.join(folder, "launch-table");
  await writeFile(bin, STAND_IN);
  await chmod(bin, 0o755);
  await writeFile(path.join(folder, "census.json"), JSON.stringify(CENSUS));
  process.env.LAUNCH_TABLE_BIN = bin;
  const callsFile = path.join(folder, "calls.jsonl");
  const calls = async (): Promise<string[][]> => (fs.existsSync(callsFile) ? (await readFile(callsFile, "utf8")).split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

  let router: any;
  let express: any;
  try {
    express = (await import("express")).default;
    const mod: any = await import("../../server/modules/agent-launch/index.ts");
    router = mod.createAgentLaunchModule().router;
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
  const send = async (method: string, route: string, body: unknown) => {
    const response = await fetch(origin + route, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: response.status, text: await response.text() };
  };
  const wrong: string[] = [];
  const last = async () => (await calls()).at(-1) ?? null;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

  const save = await send("PUT", "/profiles", { name: "Night shift" });
  if (save.status !== 200 || save.text.trim() !== JSON.stringify(CENSUS)) wrong.push(`PUT /profiles answered ${save.status} ${save.text.slice(0, 80)}, not the CLI's census`);
  if (!same(await last(), ["profile", "save", "--name=Night shift"])) wrong.push(`PUT /profiles {name} ran ${JSON.stringify(await last())}`);

  await send("PUT", "/profiles", { name: "Night shift", replace: false });
  if (!same(await last(), ["profile", "save", "--name=Night shift"])) wrong.push(`PUT replace:false ran ${JSON.stringify(await last())}, not without --replace`);
  await send("PUT", "/profiles", { name: "Night shift", replace: true });
  if (!same(await last(), ["profile", "save", "--name=Night shift", "--replace"])) wrong.push(`PUT replace:true ran ${JSON.stringify(await last())}`);

  await send("POST", "/profiles/load", { name: "--model=x; rm -rf" });
  if (!same(await last(), ["profile", "load", "--name=--model=x; rm -rf"])) wrong.push(`POST /profiles/load of a dash name ran ${JSON.stringify(await last())}, not one --name= token`);
  const del = await send("POST", "/profiles/delete", { name: "Night shift" });
  if (del.status !== 200 || !same(await last(), ["profile", "delete", "--name=Night shift"])) wrong.push(`POST /profiles/delete answered ${del.status} and ran ${JSON.stringify(await last())}`);

  const refused = await send("POST", "/profiles/load", { name: "nope" });
  let said = "";
  try { said = JSON.parse(refused.text).error; } catch { /* not JSON */ }
  if (refused.status !== 400 || said !== REFUSAL) wrong.push(`a CLI refusal answered ${refused.status} ${refused.text.slice(0, 100)}, not a 400 carrying its sentence untouched`);

  const before = (await calls()).length;
  const bad: Array<[string, string, unknown]> = [
    ["PUT", "/profiles", {}], ["PUT", "/profiles", { name: "" }], ["PUT", "/profiles", { name: "x".repeat(201) }],
    ["PUT", "/profiles", { name: "a\u0000b" }], ["PUT", "/profiles", { name: "a\u007fb" }], ["PUT", "/profiles", { name: "a\u0085b" }],
    ["PUT", "/profiles", { name: 7 }], ["PUT", "/profiles", { name: "ok", replace: "yes" }], ["PUT", "/profiles", { name: "ok", extra: 1 }],
    ["POST", "/profiles/load", { name: "ok", replace: true }], ["POST", "/profiles/delete", { name: "a\nb" }], ["POST", "/profiles/load", []],
  ];
  for (const [method, route, body] of bad) {
    const r = await send(method, route, body);
    if (r.status !== 400) wrong.push(`${method} ${route} ${JSON.stringify(body).slice(0, 40)} answered ${r.status}, not a 400`);
  }
  if ((await calls()).length !== before) wrong.push(`a refused body reached the CLI: ${JSON.stringify((await calls()).slice(before))}`);
  const edge = await send("PUT", "/profiles", { name: "y".repeat(200) });
  if (edge.status !== 200) wrong.push(`a 200-character name answered ${edge.status}, not through`);

  if (wrong.length > 0) return broken(wrong.join("; ").slice(0, 900));
  return held("save/load/delete ran one --name= token each (--replace only when true), the census and the CLI's refusal came back untouched, and twelve bad bodies were 400s that reached no CLI");
});
