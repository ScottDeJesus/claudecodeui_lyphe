// rules_lane.mjs — the Rules lane (server/modules/rules) on ground a case owns: a scratch HOME holding three shelves and a hook
// manifest the case wrote, a stand-in docstore program that logs every argv it is run with, and a router served on an express
// app of its own on a loopback port, in the app's error envelope { success: false, error: { code, message } }.
//
//   import { rulesGround, serveRouter, call } from "../lib/rules_lane.mjs";
//   const ground = await rulesGround(t, "rules-routes");  // HOME, DOCSTORE_BIN, DATABASE_PATH point into the scratch folder until the case ends
//   const base = await serveRouter(t, mod.createRulesModule());
//   const r = await call(base, "DELETE", "/written/claude/" + id);   // { status, json, text }
//   ground.argv()   every argv the stand-in docstore was run with, in order
//
// Every path the lane reads comes from os.homedir(), which reads HOME at each call: the operator's shelves, his doc store and his
// hook manifest are never read or written here.

import fs from "node:fs";
import path from "node:path";

import { scratchDir } from "./scratch.mjs";

export const SHELF_FILES = {
  "CLAUDE.md": "# Global instructions\n\n## Alpha rule\n\nAlpha body line.\nAlpha second line.\n\n## Beta rule\n\nBeta body.\n",
  "RULES.md": "# Session rules\n\n## Rules\n\n- **First** rule one.\n- **Second** rule two.\n\nA paragraph rule.\n",
  "REQUIREMENTS.md": "# Session requirements\n\n## Requirements\n\n- **Need** one.\n",
};
export const RULE_TOKEN = "INV-91001";
export const OTHER_TOKEN = "INV-91002";
export const DOOR_SENTENCE = "the store's lock is held by another writer";
export const RETIRE_TAIL = ["--reason", "Removed by the operator on the Rules screen", "--actor", "operator:rules-screen"];
export const LISTED_RULE = {
  token: RULE_TOKEN, title: "A case rule", repo: "claudecodeui_lyphe", packagePath: "server/modules/case", packageName: "case",
  governs: ["server/modules/case/x.ts"],
};

function standIn(log) {
  const pkg = { repo: LISTED_RULE.repo, path: LISTED_RULE.packagePath, name: LISTED_RULE.packageName };
  const rule = { token: RULE_TOKEN, title: LISTED_RULE.title, governs: LISTED_RULE.governs, package: pkg };
  const ruleRow = { ...rule, body: "The case rule's body.", invariant_kind: "rule", updated_at: "2026-11-30T00:00:00Z" };
  const otherRow = { ...rule, token: OTHER_TOKEN, body: "A probe row.", invariant_kind: "probe", updated_at: null };
  const say = (value) => "console.log(" + JSON.stringify(JSON.stringify(value)) + ");";
  return [
    'const fs = require("fs");',
    "const a = process.argv.slice(2);",
    "fs.appendFileSync(" + JSON.stringify(log) + ', JSON.stringify(a) + "\\n");',
    'if (a[0] === "list" && a[1] === "--kind" && a[2] === "rule") ' + say({ rows: [rule] }),
    'else if (a[0] === "get" && a[1] === ' + JSON.stringify(RULE_TOKEN) + ") " + say({ row: ruleRow }),
    'else if (a[0] === "get" && a[1] === ' + JSON.stringify(OTHER_TOKEN) + ") " + say({ row: otherRow }),
    'else if (a[0] === "retire" && a[1] === ' + JSON.stringify(RULE_TOKEN) + ") " + say({ retired: RULE_TOKEN }),
    'else { process.stderr.write("refused: " + a.join(" ") + "\\n"); process.exit(2); }',
  ].join("\n");
}

function program(dir, name, body) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, "#!" + process.execPath + "\n" + body + "\n");
  fs.chmodSync(file, 0o755);
  return file;
}

export async function rulesGround(t, label) {
  const dir = await scratchDir(t, label);
  const home = path.join(dir, "home");
  const claude = path.join(home, ".claude");
  const hooks = path.join(claude, "hooks");
  fs.mkdirSync(hooks, { recursive: true });
  for (const [file, text] of Object.entries(SHELF_FILES)) {
    fs.writeFileSync(path.join(claude, file), text);
    fs.chmodSync(path.join(claude, file), 0o444); // the shelves land read-only, as the memory lane leaves them
  }
  const hookFile = path.join(hooks, "guard_case.py");
  fs.writeFileSync(hookFile, '"""Refuses what the case says it refuses.\n\nThe rest of the docstring."""\n');
  const manifest = path.join(hooks, "HOOKS.toml");
  fs.writeFileSync(manifest, [
    "# Written by scripts/wire-hook; do not edit.",
    "[[event]]", 'name = "PreToolUse"', "",
    "[[event.row]]", 'matcher = "Bash"', "command = " + JSON.stringify("python3 " + hookFile), "timeout = 10", "",
    "[[event.row]]", 'command = "echo plain"', "",
    "[[event]]", 'name = "Stop"', "",
    "[[event.row]]", "command = " + JSON.stringify("python3 " + hookFile + " --stop"), "timeout = 5", "",
  ].join("\n"));
  const log = path.join(dir, "docstore-argv.jsonl");
  const docstore = program(dir, "docstore", standIn(log));
  const failing = program(dir, "docstore-failing", "process.stderr.write(" + JSON.stringify(DOOR_SENTENCE + "\n") + "); process.exit(1);");
  const before = { HOME: process.env.HOME, DOCSTORE_BIN: process.env.DOCSTORE_BIN, DATABASE_PATH: process.env.DATABASE_PATH };
  t.defer(() => {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.HOME = home;
  process.env.DOCSTORE_BIN = docstore;
  process.env.DATABASE_PATH = path.join(dir, "auth.db");
  return {
    dir, home, manifest, docstore, failing, missing: path.join(dir, "no-docstore-here"),
    shelf: (file) => path.join(claude, file),
    argv: () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : []),
  };
}

export async function serveRouter(t, router) {
  const { default: express } = await import("express");
  const app = express();
  app.use(express.json());
  app.use("/api/rules", router);
  app.use((error, _request, response, _next) => {
    response.status(error?.statusCode ?? 500).json({ success: false, error: { code: error?.code ?? null, message: String(error?.message ?? error) } });
  });
  const server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  t.defer(() => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); }));
  return "http://127.0.0.1:" + server.address().port;
}

export async function call(base, method, route) {
  const response = await fetch(base + "/api/rules" + route, { method });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = null; }
  return { status: response.status, json, text };
}
