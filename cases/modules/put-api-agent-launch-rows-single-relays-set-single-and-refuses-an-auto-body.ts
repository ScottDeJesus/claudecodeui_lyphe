// protects: server/modules/agent-launch/agent-launch.service.ts, server/modules/agent-launch/agent-launch.routes.ts, server/modules/agent-launch/agent-launch.module.ts, src/shared/api.ts
// writes: none
//
// THE SINGLE ROW SAVES (single-session-builds, S11). Edit Agent Chains saves the Single session row as PUT /api/agent-launch/rows/single with
// its model and effort: the service passes `set single --model M --effort E` to the launch table's CLI and answers the census it printed.
// CloudCLI parses no launch.toml (INV-5703) and [single.auto] is edited by hand, so a body naming `auto`, a field a row does not take, or a
// dash word is a 400 that reaches no CLI. GET relays the census whole, the single row's `auto` kept. The CLI is a stand-in
// (LAUNCH_TABLE_BIN) that records each argv; the real launch table is never written.

import { chmod, readFile, writeFile } from "node:fs/promises";
import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const AUTO = { at: 38, large: "fable", small: "opus" };
const CENSUS = {
  file: "/scratch/launch.toml", state: "ok", problems: [], defaults: {},
  choices: { models: ["opus", "sonnet", "fable"], efforts: ["low", "medium", "high", "xhigh", "max"], single_models: ["opus", "fable", "sonnet"] },
  rows: [
    { name: "tweak", kind: "tweak", model: "opus", model_pinned: false, effort: "high", effort_pinned: true, lanes: [] },
    { name: "single", kind: "single", lane: "chain", model: "fable", model_pinned: true, effort: "medium", effort_pinned: true, auto: AUTO, lanes: [] },
  ],
};
const STAND_IN = `#!/usr/bin/env node
const fs = require("node:fs"); const path = require("node:path");
const home = path.dirname(process.argv[1]); const argv = process.argv.slice(2);
fs.appendFileSync(path.join(home, "calls.jsonl"), JSON.stringify(argv) + "\\n");
console.log(fs.readFileSync(path.join(home, "census.json"), "utf8"));
`;

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const folder = await scratchDir(t, "single-row-save");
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
  const put = async (name: string, body: unknown) => {
    const response = await fetch(`${origin}/rows/${encodeURIComponent(name)}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: response.status, text: await response.text() };
  };

  const wrong: string[] = [];
  const saved = await put("single", { model: "fable", effort: "medium" });
  const argv = (await calls()).at(-1) ?? null;
  if (saved.status !== 200 || saved.text.trim() !== JSON.stringify(CENSUS)) wrong.push(`PUT rows/single {model, effort} answered ${saved.status} ${saved.text.slice(0, 120)}, not the census the CLI printed`);
  if (JSON.stringify(argv) !== JSON.stringify(["set", "single", "--model", "fable", "--effort", "medium"])) wrong.push(`PUT rows/single {model, effort} ran ${JSON.stringify(argv)}, not set single --model fable --effort medium`);

  for (const [label, body] of [["an auto body", { auto: { at: 1, large: "opus", small: "opus" } }], ["a field no row takes", { at: 5 }], ["a dash model", { model: "--effort" }]] as const) {
    const heard = (await calls()).length;
    const refused = await put("single", body);
    const ran = (await calls()).length !== heard;
    if (refused.status !== 400 || ran) wrong.push(`PUT rows/single ${label} answered ${refused.status}${ran ? " and reached the CLI" : ""}, not a 400 that reaches no CLI`);
  }

  const response = await fetch(origin + "/");
  const read = await response.text();
  let auto: unknown = null;
  try { auto = JSON.parse(read).rows.find((r: any) => r.name === "single")?.auto ?? null; } catch { /* judged below */ }
  if (response.status !== 200 || JSON.stringify(auto) !== JSON.stringify(AUTO)) wrong.push(`GET / answered ${response.status} with the single row's auto ${JSON.stringify(auto)}, not ${JSON.stringify(AUTO)} kept whole`);

  if (wrong.length > 0) return broken(wrong.join("; ").slice(0, 900));
  return held("set single --model fable --effort medium relayed with its census; an auto body, a stray field and a dash model were each a 400 that reached no CLI; GET kept the single row's auto whole");
});