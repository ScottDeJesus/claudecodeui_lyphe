// protects: warden/src/diag-db.mjs
// writes: none
// It touches no database and writes no file: readDatabaseTool runs in-process with its psql `run` stubbed.
//
// db.read masks every credential-named column whatever the other cells of a row hold. psql's unaligned text (-A -F tab)
// escapes no line break or tab inside a value, so a row whose note holds one spans several lines or carries extra cells,
// and a guard that splits on lines passed those lines through unmasked. The stub answers in whatever shape the tool asks
// psql for (--csv, -z/-0, -F/-R, -t), so the case judges the promise, not the format: no credential value comes back,
// a record that is not whole is never passed through, and the rows cutoff counts records, not lines.

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const HEADER = ["token", "note", "id"];
const RECORDS = [
  ["SECRETVALUE1", "first line\nsecond line", "7"],
  ["SECRETVALUE2", "left\tright", "8"],
  ["SECRETVALUE3", "plain", "9"],
];
const STRAY = ["SECRETVALUE4"];
const DSN = "postgresql://cerberus_diag@127.0.0.1:5433/postgres";
const QUERY = "select token, note, id from case_rows";
const VALUED = new Set(["-F", "-R", "-c", "-d", "-v", "-P", "-f", "-o", "-U", "-h", "-p"]);

/** The output shape psql would print for these arguments. */
function shapeOf(argv) {
  const a = argv.map(String);
  const flags = new Set();
  for (let i = 0; i < a.length; i++) {
    if (VALUED.has(a[i])) { i++; continue; }
    if (/^-[A-Za-z0-9]+$/.test(a[i])) for (const ch of a[i].slice(1)) flags.add(ch);
  }
  const after = (flag) => { const i = a.indexOf(flag); return i >= 0 ? a[i + 1] : undefined; };
  const long = (prefix) => a.find((x) => x.startsWith(prefix))?.slice(prefix.length);
  const csv = a.includes("--csv") || a.some((x) => /\bformat=csv\b/.test(x));
  const fsep = flags.has("z") || a.includes("--field-separator-zero") ? "\0" : after("-F") ?? long("--field-separator=") ?? "|";
  const rsep = flags.has("0") || a.includes("--record-separator-zero") ? "\0" : after("-R") ?? long("--record-separator=") ?? "\n";
  const tuplesOnly = flags.has("t") || a.includes("--tuples-only");
  return { csv, fsep, rsep, tuplesOnly };
}

const csvField = (v) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

function psqlText(argv, records) {
  const s = shapeOf(argv);
  const rows = s.tuplesOnly ? records : [HEADER, ...records];
  if (s.csv) return rows.map((r) => r.map(csvField).join(",")).join("\n") + "\n";
  return rows.map((r) => r.join(s.fsep)).join(s.rsep) + (s.rsep === "\0" ? "\0" : "\n");
}

const show = (answer) => JSON.stringify(String(answer?.text ?? "").slice(0, 160));

runCase(async () => {
  const { readDatabaseTool } = await import(pathToFileURL(path.join(ROOT, "warden/src/diag-db.mjs")).href);
  const ask = (records, rows) =>
    readDatabaseTool({ dsn: DSN, query: QUERY, rows }, { run: async (_cmd, argv) => ({ ok: true, text: psqlText(argv ?? [], records), truncated: false }) });
  const fails = [];

  const whole = await ask(RECORDS, 200);
  const leaked = ["SECRETVALUE1", "SECRETVALUE2", "SECRETVALUE3"].filter((v) => String(whole.text).includes(v));
  if (leaked.length) fails.push(`warden/src/diag-db.mjs hands back the token column unmasked (${leaked.join(", ")}): ${show(whole)}`);

  const stray = await ask([...RECORDS, STRAY], 200);
  if (String(stray.text).includes("SECRETVALUE4")) fails.push(`warden/src/diag-db.mjs passes a record that is not whole through with its credential: ${show(stray)}`);

  const exact = await ask(RECORDS, 3);
  if (exact.ok && (exact.truncated || /more rows?\b/.test(String(exact.text)))) fails.push(`warden/src/diag-db.mjs cuts 3 records at rows=3 (it counts lines, not records): ${show(exact)}`);

  const cut = await ask(RECORDS, 2);
  if (cut.ok && !(cut.truncated && /\b1 more row/.test(String(cut.text)))) fails.push(`warden/src/diag-db.mjs does not say 1 more row for 3 records at rows=2: ${show(cut)}`);

  if (fails.length) return broken(fails.join(" | "));
  return held(`no token value came back from a line-break row, a tab row, a plain row or a stray record; rows counts records. Answer: ${show(whole)}`);
});