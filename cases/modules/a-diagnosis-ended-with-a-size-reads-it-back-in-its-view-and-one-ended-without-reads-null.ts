// protects: server/modules/database/cerberus-schema.ts, server/modules/database/repositories/cerberus-diagnoses.db.ts, server/modules/cerberus/read-model/diagnosis-views.ts
// writes: none
//
// THE SIZE IS KEPT WITH THE OUTCOME (cerberus--fix-pipeline, interface G). The next CERBERUS_MIGRATIONS step adds
// diagnoses.sizing TEXT (JSON); the repository's end writes it with the outcome; the view the tab and GET /diagnoses/:id read
// carries it back. A diagnosis ended without one (made before sizes, or failed) reads null. Scratch store; nothing live.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const msg = (error: unknown) => String((error as Error)?.message ?? error).split("\n")[0];
const scratch = (t: { defer: (cleanup: () => unknown) => void }, tag: string) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "case-" + tag + "-"));
  t.defer(() => fs.rmSync(dir, { recursive: true, force: true }));
  process.env.CERBERUS_DB_PATH = path.join(dir, "cerberus.db");
  process.env.CERBERUS_KEY_PATH = path.join(dir, "center.key");
  process.env.DATABASE_PATH = path.join(dir, "auth.db");
  return dir;
};

const SIZE = { size: "fixable", by: "automation", entry: "svc-renew-password", why: "An automation for the expired password already exists." };
const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  scratch(t, "sizing-store");
  let db: any;
  let views: any;
  try {
    db = await import(ROOT + "/server/modules/database/index.ts");
    views = await import(ROOT + "/server/modules/cerberus/read-model/diagnosis-views.ts");
  } catch (error) {
    return cannotRun("the database barrel or diagnosis-views.ts would not load: " + msg(error));
  }
  const T = Date.now() - 60000;
  const D = db.cerberusDiagnosesDb;
  const wrong: string[] = [];
  let conn: any;
  try {
    conn = db.getCerberusConnection();
    for (const id of ["sized", "unsized", "failed"]) {
      D.insert({ id, node: "case-node", check_key: "svc/" + id, asked_by: "case", by: "you", model: "haiku", started_at: T });
    }
  } catch (error) {
    return cannotRun("the scratch store would not take the diagnoses: " + msg(error));
  }
  const cols = conn.prepare("PRAGMA table_info(diagnoses)").all().map((c: any) => c.name);
  if (!cols.includes("sizing")) wrong.push("the diagnoses table has no sizing column (" + cols.join(",") + ")");
  const doneFields = { endedAt: T + 1000, summary: "The password expired.", evidence: JSON.stringify(["passwd: password expired on 2026-11-27"]) };
  let ended = false;
  for (const sizing of [JSON.stringify(SIZE), SIZE]) {
    try { ended = D.end("sized", "done", { ...doneFields, sizing }); break; } catch (error) { if (sizing === SIZE) wrong.push("end refused the sizing: " + msg(error)); }
  }
  if (!ended) wrong.push("the sized diagnosis did not end");
  try {
    D.end("unsized", "done", doneFields);
    D.end("failed", "failed", { endedAt: T + 1000, error: "The agent ended without submitting a diagnosis." });
  } catch (error) {
    return cannotRun("the store would not end a diagnosis without a sizing: " + msg(error));
  }
  if (cols.includes("sizing")) {
    const raw = conn.prepare("SELECT sizing FROM diagnoses WHERE id = ?").get("sized")?.sizing;
    let stored: unknown = raw;
    try { stored = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { /* judged below */ }
    if (canon(stored) !== canon(SIZE)) wrong.push("the sized row's column holds " + JSON.stringify(raw));
    for (const id of ["unsized", "failed"]) {
      const v = conn.prepare("SELECT sizing FROM diagnoses WHERE id = ?").get(id)?.sizing;
      if (v !== null) wrong.push("the " + id + " row's column holds " + JSON.stringify(v) + ", not NULL");
    }
  }
  try {
    const sized = views.diagnosisViewById("sized");
    if (canon(sized?.sizing) !== canon(SIZE)) wrong.push("the sized view reads sizing " + JSON.stringify(sized?.sizing));
    for (const id of ["unsized", "failed"]) {
      const v = views.diagnosisViewById(id);
      if (!v || v.sizing !== null) wrong.push("the " + id + " view reads sizing " + JSON.stringify(v?.sizing) + ", not null");
    }
  } catch (error) {
    return cannotRun("diagnosisViewById threw: " + msg(error));
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the sizing column holds the sized diagnosis's JSON and NULL for the other two; the view reads the size back whole and null for the unsized and the failed");
});
