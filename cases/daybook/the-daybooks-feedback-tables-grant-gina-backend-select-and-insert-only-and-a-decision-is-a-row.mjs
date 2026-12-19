// protects: /home/lyphe/.claude/gina/db/migrations/010_feedback.sql, /home/lyphe/.claude/gina/gina_app/feedback.py
// writes: none
// The live gina_app schema and gina_app/feedback.py → role gina_backend's grants on feedback and feedback_outcomes are read from information_schema, and the module's SQL is read → exactly SELECT and INSERT on each table, no UPDATE or DELETE grant, no UPDATE or DELETE statement in feedback.py, and decide() turns a primary-key conflict into Decided.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { broken, held, runCase } from "/home/lyphe/.claude/claudecodeui_lyphe/cases/lib/case.mjs";
const GINA = process.env.CASE_GINA_ROOT || "/home/lyphe/.claude/gina";
const ENV_FILE = process.env.CASE_ENV_FILE || path.join(GINA, ".internal.env");
const readSecret = () => (fs.readFileSync(ENV_FILE, "utf8").match(/^EIS_INTERNAL_SECRET=(.+)$/m) || [])[1]?.trim();

runCase(async () => {
  let rows;
  try {
    const out = execFileSync(process.env.HOME + "/.claude/scripts/sc-db", ["sql", "select table_name||':'||privilege_type as g from information_schema.role_table_grants where grantee='gina_backend' and table_schema='gina_app' and table_name in ('feedback','feedback_outcomes') order by 1"], { encoding: "utf8", timeout: 60000 });
    rows = out.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l).g);
  } catch (e) { return broken("sc-db could not read the grants: " + String(e.message).split("\n")[0]); }
  const want = ["feedback:INSERT", "feedback:SELECT", "feedback_outcomes:INSERT", "feedback_outcomes:SELECT"];
  if (JSON.stringify(rows) !== JSON.stringify(want)) return broken("gina_backend's grants read " + JSON.stringify(rows) + ", not " + JSON.stringify(want));
  let src; try { src = fs.readFileSync(path.join(GINA, "gina_app/feedback.py"), "utf8"); } catch { return broken("gina_app/feedback.py is not on disk"); }
  const code = src.replace(/^\s*"""[\s\S]*?"""/gm, "").replace(/#.*$/gm, "");
  const sql = [...code.matchAll(/\b(update|delete)\s+(from\s+)?[\w.]+/gi)].map((m) => m[0]);
  if (sql.length) return broken("feedback.py carries a rewriting statement: " + sql.slice(0, 2).join(" | "));
  if (/do\s+update/i.test(code)) return broken("feedback.py rewrites a row on conflict (DO UPDATE)");
  if (!/on\s+conflict\s*\(\s*feedback_id\s*\)\s+do\s+nothing/i.test(code) || !/raise\s+Decided\(/.test(code)) return broken("decide() does not turn a primary-key conflict (ON CONFLICT (feedback_id) DO NOTHING) into Decided");
  return held("gina_backend holds SELECT and INSERT only on both tables; feedback.py has no UPDATE or DELETE and decide() raises Decided on the conflict");
});
