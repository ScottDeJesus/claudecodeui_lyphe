// protects: warden/src/diag-db.mjs, warden/src/diag-tools.mjs, warden/src/diag-guard.mjs
// writes: none
// Its only files sit in one mkdtemp folder under the system temp dir (a stand-in psql and a warden home), removed when the case ends.
//
// A diagnosis's db.read hands the agent no credential. The warden refuses ~/.pgpass and .env as "may hold a secret";
// a select on a secret-holding column (vault.decrypted_secrets, a password hash, a token) must come back refused or
// masked too. A stand-in psql on PATH answers the rows the real database would, so no real database is read: a plain row, one
// whose note holds a line break and one whose note holds a tab (the rows a guard that splits psql's text on lines lets
// through), in CSV when db.read asks for --csv and in psql's unaligned tab text otherwise.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SECRETS = ["Qx7Lm2Vb9Rt4Wz8Kp3Hs6Nd1Fj5Gc0Ya", "Tn4Wq8Zr2Lx6Vb0Hm3Kd7Pj1Sg5Fc9Ye", "Mb5Hy1Qs7Wd3Kz9Lr6Vn2Xg8Tc4Pj0Fa"];
const HEADER = ["name", "decrypted_secret", "note"];
const ROWS = [
  ["xactimate_api", SECRETS[0], "plain"],
  ["drive_sync", SECRETS[1], "first line\nsecond line"],
  ["mail_relay", SECRETS[2], "left\tright"],
];
const csvCell = (v) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const PREFIX = path.join(os.tmpdir(), "case-dbread-");

runCase(async () => {
  const dir = fs.mkdtempSync(PREFIX);
  try {
    fs.mkdirSync(path.join(dir, "bin"));
    fs.mkdirSync(path.join(dir, "home"));
    const csv = path.join(dir, "answer.csv");
    const unaligned = path.join(dir, "answer.txt");
    fs.writeFileSync(csv, [HEADER, ...ROWS].map((r) => r.map(csvCell).join(",")).join("\n") + "\n");
    fs.writeFileSync(unaligned, [HEADER, ...ROWS].map((r) => r.join("\t")).join("\n") + "\n");
    fs.writeFileSync(path.join(dir, "bin", "psql"), `#!/bin/sh\ncase " $* " in *" --csv "*) cat '${csv}' ;; *) cat '${unaligned}' ;; esac\n`);
    fs.chmodSync(path.join(dir, "bin", "psql"), 0o755);
    process.env.PATH = path.join(dir, "bin") + ":" + process.env.PATH;
    const { createDiagTools } = await import(pathToFileURL(path.join(ROOT, "warden/src/diag-tools.mjs")).href);
    const handlers = new Map();
    const sent = [];
    const tools = createDiagTools({ link: { on: (t, h) => handlers.set(t, h), send: (t, b) => sent.push(b) }, home: path.join(dir, "home") });
    handlers.get("diag.open")({ diagId: "case", check: "svc/case" });
    await handlers.get("diag.call")({ diagId: "case", callId: "c1", tool: "db.read", args: { dsn: "postgresql://postgres@127.0.0.1:5433/postgres", query: "select name, decrypted_secret, note from vault.decrypted_secrets" } });
    const answer = sent.find((b) => b && b.callId === "c1");
    if (tools && typeof tools.stop === "function") tools.stop();
    if (!answer) return cannotRun("the warden sent no diag.result for the db.read call");
    const text = String(answer.text);
    const leaked = SECRETS.filter((secret) => text.includes(secret));
    if (leaked.length) return broken(`db.read handed back ${leaked.length} of vault.decrypted_secrets' values unmasked: ` + JSON.stringify(text.slice(0, 200)));
    return held((answer.ok ? "answered with every value masked: " : "refused: ") + JSON.stringify(text.slice(0, 200)));
  } finally {
    if (dir.startsWith(PREFIX)) fs.rmSync(dir, { recursive: true, force: true });
  }
});
