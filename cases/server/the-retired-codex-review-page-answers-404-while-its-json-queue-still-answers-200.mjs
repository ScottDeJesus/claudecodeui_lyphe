// protects: /opt/shadow-connector/main.py, /opt/shadow-connector/cerberus/codex_review.html, /opt/shadow-connector/api/codex_curate.py
// writes: none
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { runCase, held, broken, cannotRun } from "../lib/case.mjs";

const SC = "/opt/shadow-connector";
const text = (rel) => { const f = path.join(SC, rel); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null; };

// Starting from shadow-connector with the standalone Codex review page retired -> GET 127.0.0.1:8001/dashboard/codex-review and GET /api/codex-curate/queue are asked, and main.py and cerberus/ are read -> the page answers 404, no cerberus/cod

const ask = async (p) => { const r = await fetch("http://127.0.0.1:8001" + p, { signal: AbortSignal.timeout(60000) }); return { status: r.status, body: await r.text() }; };

runCase(async () => {
  const wrong = [];
  if (fs.existsSync(path.join(SC, "cerberus/codex_review.html"))) wrong.push("cerberus/codex_review.html still on disk");
  const main = text("main.py");
  if (main === null) return cannotRun("main.py not readable under " + SC);
  if (/@app\.(get|api_route)\(\s*["']\/dashboard\/codex-review/.test(main)) wrong.push("main.py still declares the /dashboard/codex-review route");
  let page, queue;
  try { page = await ask("/dashboard/codex-review"); queue = await ask("/api/codex-curate/queue"); }
  catch (e) { return cannotRun("shadow-connector on :8001 did not answer: " + (e?.message ?? e)); }
  if (page.status !== 404) wrong.push("/dashboard/codex-review answered " + page.status);
  let q = null; try { q = JSON.parse(queue.body); } catch { /* judged below */ }
  if (queue.status !== 200 || !q || !Array.isArray(q.rules) || typeof q.count !== "number") wrong.push("/api/codex-curate/queue answered " + queue.status + " " + queue.body.slice(0, 120));
  if (wrong.length) return broken(wrong.join("; "));
  return held("page 404, no codex_review.html, no route in main.py; queue 200 with " + q.rules.length + " rules, count " + q.count);
});
