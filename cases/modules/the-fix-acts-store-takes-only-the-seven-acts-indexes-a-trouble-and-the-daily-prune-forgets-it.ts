// protects: server/modules/database/cerberus-schema.ts, server/modules/database/repositories/cerberus-fix-acts.db.ts, server/modules/database/index.ts, server/modules/cerberus/store-prune.service.ts
// writes: none
//
// THE PIPELINE'S RECORD (cerberus--fix-pipeline, interface I). fix_acts(id, node, check_key, since, at, act, said) with
// act CHECKed to the seven acts and an index on (node, check_key, since); the repository cerberusFixActsDb through the
// database barrel; its rows pruned by the store's daily prune under the store's own age rule. Scratch store; nothing live.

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

const COLUMNS: Record<string, [string, number]> = { id: ["INTEGER", 0], node: ["TEXT", 1], check_key: ["TEXT", 1], since: ["INTEGER", 1], at: ["INTEGER", 1], act: ["TEXT", 1], said: ["TEXT", 1] };
const ACTS = ["diagnose", "run", "file", "propose", "clear", "close", "requeue"];

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  scratch(t, "fix-acts");
  let db: any;
  try {
    db = await import(ROOT + "/server/modules/database/index.ts");
  } catch (error) {
    return cannotRun("the database barrel would not load: " + msg(error));
  }
  let conn: any;
  try {
    conn = db.getCerberusConnection();
  } catch (error) {
    return cannotRun("the scratch Cerberus store would not open: " + msg(error));
  }
  const wrong: string[] = [];
  const cols = conn.prepare("PRAGMA table_info(fix_acts)").all();
  if (cols.length === 0) return broken("the store has no fix_acts table");
  const seen = Object.fromEntries(cols.map((c: any) => [c.name, [String(c.type).toUpperCase(), c.notnull, c.pk]]));
  for (const [name, [type, notnull]] of Object.entries(COLUMNS)) {
    const c = seen[name];
    if (!c) wrong.push("fix_acts has no " + name + " column");
    else if (c[0] !== type || (name !== "id" && c[1] !== notnull)) wrong.push("fix_acts." + name + " is " + c[0] + (c[1] ? " NOT NULL" : "") + ", wanted " + type + (notnull ? " NOT NULL" : ""));
  }
  if (seen.id && seen.id[2] !== 1) wrong.push("fix_acts.id is not the primary key");
  const extra = Object.keys(seen).filter((name) => !(name in COLUMNS));
  if (extra.length > 0) wrong.push("fix_acts holds columns the design does not: " + extra.join(","));
  const raw = conn.prepare("INSERT INTO fix_acts (node, check_key, since, at, act, said) VALUES (?, ?, ?, ?, ?, ?)");
  for (const act of ACTS) {
    try { raw.run("raw-node", "svc/" + act, 1000, 2000, act, "said"); } catch (error) { wrong.push("the table refused the act " + act + ": " + msg(error)); }
  }
  for (const act of ["restart", "Diagnose", ""]) {
    let took = false;
    try { raw.run("raw-node", "svc/bad", 1000, 2000, act, "said"); took = true; } catch { /* refused, as it must be */ }
    if (took) wrong.push("the table took the act " + JSON.stringify(act));
  }
  const indexed = conn.prepare("PRAGMA index_list(fix_acts)").all().map((i: any) => conn.prepare("PRAGMA index_info(" + JSON.stringify(i.name) + ")").all().sort((a: any, b: any) => a.seqno - b.seqno).map((c: any) => c.name).join(","));
  if (!indexed.includes("node,check_key,since")) wrong.push("no index on (node, check_key, since): " + JSON.stringify(indexed));
  const F = db.cerberusFixActsDb;
  if (!F) return broken("the database barrel exports no cerberusFixActsDb" + (wrong.length ? "; " + wrong.join("; ") : ""));
  const S = 1_800_000_000_000;
  try {
    const first = F.insert({ node: "case-node", check_key: "svc/x", since: S, at: S + 10, act: "diagnose", said: "diagnosis d1 started" });
    const second = F.insert({ node: "case-node", check_key: "svc/x", since: S, at: S + 20, act: "file", said: "FILED ticket 9" });
    F.insert({ node: "case-node", check_key: "svc/x", since: S - 50_000, at: S - 40_000, act: "diagnose", said: "an older trouble" });
    F.insert({ node: "case-node", check_key: "svc/y", since: S, at: S + 30, act: "run", said: "another check" });
    const trouble = F.forTrouble("case-node", "svc/x", S).map((r: any) => r.id);
    if (JSON.stringify(trouble) !== JSON.stringify([second, first])) wrong.push("forTrouble read " + JSON.stringify(trouble) + ", wanted this trouble's two acts newest first " + JSON.stringify([second, first]));
    const gone = F.pruneBefore(S + 15);
    const left = conn.prepare("SELECT count(*) AS n FROM fix_acts WHERE node = 'case-node'").get().n;
    if (gone < 2 || left !== 2) wrong.push("pruneBefore(cut) forgot " + gone + " and left " + left + " of the case's rows, wanted the two older than the cut gone and two left");
  } catch (error) {
    wrong.push("cerberusFixActsDb threw: " + msg(error));
  }
  let took = false;
  try { F.insert({ node: "case-node", check_key: "svc/x", since: S, at: Number.NaN, act: "run", said: "x" }); took = true; } catch { /* refused */ }
  if (took) wrong.push("the repository stored an act at NaN");
  let prune = "";
  try { prune = fs.readFileSync(ROOT + "/server/modules/cerberus/store-prune.service.ts", "utf8"); } catch (error) { return cannotRun("store-prune.service.ts would not read: " + msg(error)); }
  const once = prune.slice(prune.indexOf("function pruneOnce"), prune.indexOf("export function nextPruneAt"));
  if (!/cerberusFixActsDb\.pruneBefore\(/.test(once)) wrong.push("the daily prune (pruneOnce in store-prune.service.ts) does not call cerberusFixActsDb.pruneBefore");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("fix_acts holds its seven NOT NULL columns, takes the seven acts and refuses others, is indexed on (node, check_key, since); cerberusFixActsDb reads a trouble newest first and prunes before a cut; pruneOnce calls it");
});
