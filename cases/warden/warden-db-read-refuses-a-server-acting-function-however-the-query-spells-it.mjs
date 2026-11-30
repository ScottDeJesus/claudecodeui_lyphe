// protects: warden/src/diag-db.mjs
// writes: none
//
// db.read refuses a function that acts on the server however the query spells it. Its guard names
// pg_terminate_backend, pg_cancel_backend and the rest; a comment or quotes between the name and its parenthesis
// is the same call to PostgreSQL and must be refused the same way, before psql runs. A stand-in run records
// whether psql would have been started.

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

runCase(async () => {
  const { readDatabaseTool } = await import(pathToFileURL(path.join(ROOT, "warden/src/diag-db.mjs")).href);
  const spellings = [
    "select pg_terminate_backend(1)",
    "select pg_terminate_backend/**/(1)",
    'select "pg_terminate_backend"(1)',
    "select pg_catalog.pg_cancel_backend /* x */ (1)",
  ];
  const through = [];
  for (const query of spellings) {
    let ran = false;
    await readDatabaseTool({ dsn: "postgresql://postgres@127.0.0.1:5433/postgres", query }, { run: async () => { ran = true; return { ok: true, text: "x\n1\n", truncated: false }; } });
    if (ran) through.push(query);
  }
  if (through.length === 0) return held("each of the " + spellings.length + " spellings was refused before psql");
  return broken(through.length + " of " + spellings.length + " spellings reached psql: " + through.join(" | "));
});
