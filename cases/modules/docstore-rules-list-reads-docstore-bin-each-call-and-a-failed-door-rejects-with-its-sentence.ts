// protects: server/modules/rules/docstore-rules.service.ts, server/shared/rules-types.ts
// writes: none
//
// The Rules screen's DocStore tab lists the store's rule rows through its CLI. The program is DOCSTORE_BIN read at EACH call (a
// stand-in named for one run never outlives it), the list's package { repo, path, name } is spread flat, and a door that does not
// answer rejects carrying the door's own stderr sentence (the routes' 502). Unset, it reads the live store and agrees with the CLI.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const SERVICE = "../../server/modules/rules/docstore-rules.service.ts";
const PREFIX = path.join(os.tmpdir(), "case-rules-list-");
const LIST = '{"rows":[{"token":"INV-3","title":"First","governs":["a.py","b.ts"],"package":{"repo":"house","path":"hooks","name":"hooks"}},{"token":"INV-11","title":"Second","governs":[],"package":{"repo":"lyphecli","path":"server","name":"server"}}]}';
const SENTENCE = "docstore: the store is locked by another writer (stand-in)";
const LISTING = ["#!/bin/bash", "printf '%s\\n' \"$*\" >> \"$RULES_CASE_LOG\"", "echo '" + LIST + "'", ""].join("\n");
const FAILING = ["#!/bin/bash", "echo '" + SENTENCE + "' >&2", "exit 1", ""].join("\n");
const WANT = [
  { token: "INV-3", title: "First", repo: "house", packagePath: "hooks", packageName: "hooks", governs: ["a.py", "b.ts"] },
  { token: "INV-11", title: "Second", repo: "lyphecli", packagePath: "server", packageName: "server", governs: [] },
];

const canon = (row: any) => JSON.stringify(Object.keys(row).sort().reduce((acc: any, key) => { acc[key] = row[key]; return acc; }, {}));

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

runCase(async () => {
  const dir = fs.mkdtempSync(PREFIX);
  const savedBin = process.env.DOCSTORE_BIN;
  const savedLog = process.env.RULES_CASE_LOG;
  try {
    const listing = path.join(dir, "docstore-listing");
    const failing = path.join(dir, "docstore-failing");
    const log = path.join(dir, "calls.log");
    fs.writeFileSync(listing, LISTING, { mode: 0o755 });
    fs.writeFileSync(failing, FAILING, { mode: 0o755 });
    fs.writeFileSync(log, "");
    process.env.RULES_CASE_LOG = log;
    process.env.DOCSTORE_BIN = listing;
    const service: any = await import(SERVICE);

    const rows = await service.listDocstoreRules();
    if (!Array.isArray(rows) || rows.length !== 2) return broken("listDocstoreRules() through the stand-in answered " + JSON.stringify(rows));
    for (let i = 0; i < WANT.length; i++) {
      if (canon(rows[i]) !== canon(WANT[i])) return broken("row " + i + " is " + canon(rows[i]) + " — not " + canon(WANT[i]));
    }
    const argv = fs.readFileSync(log, "utf8").trim();
    if (argv !== "list --kind rule") return broken("the list door was run as '" + argv + "', not 'list --kind rule'");

    process.env.DOCSTORE_BIN = failing;
    const failure: any = await service.listDocstoreRules().then(() => null, (error: unknown) => error);
    if (failure === null) return broken("DOCSTORE_BIN renamed to a stand-in exiting 1 still answered rows: the program is not read at each call");
    if (!String(failure.message).includes(SENTENCE)) return broken("a door exiting 1 rejected without its own sentence: " + String(failure.message).split("\n")[0]);

    process.env.DOCSTORE_BIN = path.join(dir, "no-such-docstore");
    const missing: any = await service.listDocstoreRules().then(() => null, (error: unknown) => error);
    if (missing === null) return broken("a docstore program that is not there answered rows");

    delete process.env.DOCSTORE_BIN;
    const live = await service.listDocstoreRules();
    const cli = JSON.parse(execFileSync(path.join(os.homedir(), ".claude", "scripts", "docstore"), ["list", "--kind", "rule"], { encoding: "utf8", timeout: 30000, maxBuffer: 64 * 1024 * 1024 }));
    if (live.length !== cli.rows.length) return broken("the live store lists " + cli.rows.length + " rule rows; listDocstoreRules() answered " + live.length);
    if (live.length > 0 && live[0].token !== cli.rows[0].token) return broken("the live first row is " + cli.rows[0].token + "; listDocstoreRules() answered " + live[0].token);
    return held("two stand-in rows spread flat from 'list --kind rule'; a renamed failing door rejected with its sentence and a missing one rejected; the live store's " + live.length + " rule rows agree with the CLI");
  } finally {
    restore("DOCSTORE_BIN", savedBin);
    restore("RULES_CASE_LOG", savedLog);
    if (dir.startsWith(PREFIX)) fs.rmSync(dir, { recursive: true, force: true });
  }
});
