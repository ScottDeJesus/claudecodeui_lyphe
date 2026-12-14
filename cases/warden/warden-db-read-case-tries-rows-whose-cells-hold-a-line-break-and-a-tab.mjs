// protects: cases/warden/warden-db-read-hands-a-diagnosis-no-credential-from-a-secret-column.mjs
// writes: none
// Its only files sit in one mkdtemp folder under the system temp dir (a mirror of the repo whose warden/src is a copy), removed when the case ends.
//
// The db.read no-credential case must try the rows a line-splitting guard lets through: one whose cell holds a line break
// and one whose cell holds a tab. This case runs that case in a mirror of the repo where warden/src/diag-db.mjs is the real
// module behind a recorder that writes down what the stand-in psql answered and the arguments db.read gave it. It then
// reads that answer in the shape those arguments ask for (--csv, -z/-0, -F/-R) and looks for both rows.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TARGET = "warden-db-read-hands-a-diagnosis-no-credential-from-a-secret-column.mjs";
const PREFIX = path.join(fs.realpathSync(os.tmpdir()), "case-dbread-rows-");
const VALUED = new Set(["-F", "-R", "-c", "-d", "-v", "-P", "-f", "-o", "-U", "-h", "-p"]);
const RECORDER = [
  "import fs from 'node:fs';",
  "import * as real from './diag-db.real.mjs';",
  "export * from './diag-db.real.mjs';",
  "export async function readDatabaseTool(args, ctx = {}) {",
  "  const run = async (cmd, argv, ...rest) => {",
  "    const answer = await ctx.run(cmd, argv, ...rest);",
  "    fs.appendFileSync(process.env.CASE_DBREAD_REC, JSON.stringify({ argv, text: answer && answer.text }) + '\\n');",
  "    return answer;",
  "  };",
  "  return real.readDatabaseTool(args, { ...ctx, run });",
  "}",
  "",
].join("\n");

function shapeOf(argv) {
  const a = (argv ?? []).map(String);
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
  return { csv, fsep, rsep };
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

/** Whether this answer holds a row with a line break in a cell, and one with a tab in a cell. */
function evidence(argv, text) {
  const s = shapeOf(argv);
  let rows;
  if (s.csv) rows = parseCsv(text);
  else {
    let body = text;
    if (body.endsWith(s.rsep)) body = body.slice(0, -s.rsep.length);
    else if (body.endsWith("\n")) body = body.slice(0, -1);
    rows = body.split(s.rsep).map((r) => r.split(s.fsep));
  }
  const width = rows[0]?.length ?? 0;
  const body = rows.slice(1);
  const cells = body.flat();
  const newline = !s.csv && s.rsep === "\n" ? body.some((r) => r.length < width) : cells.some((c) => c.includes("\n"));
  const tab = !s.csv && s.fsep === "\t" ? body.some((r) => r.length > width) : cells.some((c) => c.includes("\t"));
  return { newline, tab };
}

runCase(async () => {
  const target = path.join(ROOT, "cases/warden", TARGET);
  if (!fs.existsSync(target)) return broken(`cases/warden/${TARGET} is gone`);
  const dir = fs.mkdtempSync(PREFIX);
  try {
    const mirror = path.join(dir, "root");
    fs.mkdirSync(path.join(mirror, "cases", "warden"), { recursive: true });
    fs.mkdirSync(path.join(mirror, "warden"), { recursive: true });
    for (const entry of fs.readdirSync(ROOT)) {
      if (entry !== "warden" && entry !== "cases") fs.symlinkSync(path.join(ROOT, entry), path.join(mirror, entry));
    }
    for (const entry of fs.readdirSync(path.join(ROOT, "warden"))) {
      if (entry === "src") fs.cpSync(path.join(ROOT, "warden/src"), path.join(mirror, "warden/src"), { recursive: true });
      else fs.symlinkSync(path.join(ROOT, "warden", entry), path.join(mirror, "warden", entry));
    }
    for (const entry of fs.readdirSync(path.join(ROOT, "cases"))) {
      if (entry !== "warden") fs.symlinkSync(path.join(ROOT, "cases", entry), path.join(mirror, "cases", entry));
    }
    const src = path.join(mirror, "warden/src");
    fs.renameSync(path.join(src, "diag-db.mjs"), path.join(src, "diag-db.real.mjs"));
    fs.writeFileSync(path.join(src, "diag-db.mjs"), RECORDER);
    const copy = path.join(mirror, "cases/warden", TARGET);
    fs.copyFileSync(target, copy);
    const rec = path.join(dir, "answers.jsonl");
    const child = spawnSync(process.execPath, [copy], { env: { ...process.env, CASE_DBREAD_REC: rec }, encoding: "utf8", timeout: 60000 });
    const verdict = String(child.stdout ?? "").trim().split("\n").at(-1) ?? "";
    if (!fs.existsSync(rec)) {
      if (child.status === 2) return cannotRun(`the db.read case could not run in the mirror: ${verdict} ${String(child.stderr ?? "").slice(0, 200)}`);
      return broken(`cases/warden/${TARGET} never reached db.read's psql (exit ${child.status}): ${verdict}`);
    }
    const answers = fs.readFileSync(rec, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const seen = answers.map((a) => evidence(a.argv, String(a.text ?? "")));
    const missing = [];
    if (!seen.some((e) => e.newline)) missing.push("a line break");
    if (!seen.some((e) => e.tab)) missing.push("a tab");
    if (missing.length) {
      return broken(`cases/warden/${TARGET}: its stand-in psql answers no row whose cell holds ${missing.join(" or ")} (${answers.length} db.read answer(s), first ${JSON.stringify(String(answers[0]?.text ?? "").slice(0, 120))})`);
    }
    return held(`the db.read case's stand-in answers a line-break row and a tab row (${answers.length} db.read answer(s)); its own verdict: ${verdict.slice(0, 160)}`);
  } finally {
    if (dir.startsWith(PREFIX)) fs.rmSync(dir, { recursive: true, force: true });
  }
});