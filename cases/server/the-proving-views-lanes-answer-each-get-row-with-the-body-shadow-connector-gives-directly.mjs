// protects: server/index.ts, server/modules/proving-views/, server/shared/shadow-connector-lane.ts, server/shared/shadow-connector-lane-router.ts, /opt/shadow-connector/api/_bulletin_compare_queries.py, /opt/shadow-connector/api/codex_curate.py, /opt/shadow-connector/core/shadow_estimator/
// writes: none
//
// The proving-views lanes pass shadow-connector's bodies whole (INV-8633 rule 5). Each GET row read through the lane with the
// checks token and the same path read directly on :8001 must parse to the same JSON: the carriers, one carrier's rules (the
// smallest, so the read stays short), the codex queue and the first recent job's drilldown. The scoreboard is rebuilt by a
// half-hourly sweep, so only its top-level keys are compared. Read only. A 5xx carrying only the lane's { error }, or :8001
// not answering, means the connector is down: that cannot run, never a finding.

import { api, apiWithNoToken } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const LANE = "/api/proving-views";
const ENGINE = "http://127.0.0.1:8001";
const cut = (a) => String(a && a.text !== undefined ? a.text : a).slice(0, 160);
const laneDown = (a) => a.status >= 500 && a.json && Object.keys(a.json).join(",") === "error";
async function direct(p) {
  const r = await fetch(ENGINE + p, { signal: AbortSignal.timeout(120000) });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = null; }
  return { status: r.status, json, text };
}

const SCOREBOARD_THROUGH_LANE = false;

runCase(async () => {
  const wrong = [];
  let engine;
  try { engine = await direct("/api/bulletin-compare/carriers"); } catch (e) { return cannotRun("shadow-connector on :8001 did not answer: " + e.message); }
  if (engine.status !== 200 || !Array.isArray(engine.json)) return cannotRun("shadow-connector's carriers answered " + engine.status + " " + cut(engine));
  const pairs = [["/bulletin-compare/carriers", "/api/bulletin-compare/carriers", engine]];
  const smallest = engine.json.filter((c) => c.rule_count > 0).sort((a, b) => a.rule_count - b.rule_count)[0];
  if (smallest) {
    const q = "?bulletin_id=" + smallest.bulletin_id;
    pairs.push(["/bulletin-compare/rules" + q, "/api/bulletin-compare/rules" + q, await direct("/api/bulletin-compare/rules" + q)]);
  }
  pairs.push(["/codex-review/queue", "/api/codex-curate/queue", await direct("/api/codex-curate/queue")]);
  const board = await direct("/api/estimator/v2/shadow/scoreboard");
  const first = Array.isArray(board.json && board.json.recent_jobs) ? board.json.recent_jobs[0] : null;
  const job = typeof first === "string" ? first : first && (first.job_id || first.id || first.job);
  if (job) pairs.push(["/shadow-scoreboard/job/" + job, "/api/estimator/v2/shadow/job/" + job, await direct("/api/estimator/v2/shadow/job/" + job)]);
  else wrong.push("the engine's scoreboard named no recent job (" + board.status + ")");
  const seen = [];
  for (const [lanePath, , fromEngine] of pairs) {
    const through = await api(LANE + lanePath);
    if (laneDown(through)) return cannotRun("the lane could not reach shadow-connector (" + through.status + " " + through.json.error + ")");
    if (through.status !== fromEngine.status) wrong.push(lanePath + " answered " + through.status + " through the lane, " + fromEngine.status + " directly");
    else if (JSON.stringify(through.json) !== JSON.stringify(fromEngine.json)) wrong.push(lanePath + " through the lane differs from the engine's body: " + cut(through));
    else seen.push(lanePath.split("?")[0] + " " + through.status);
  }
  if (SCOREBOARD_THROUGH_LANE && board.status === 200) {
    const through = await api(LANE + "/shadow-scoreboard/scoreboard");
    const keys = (j) => Object.keys(j || {}).sort().join(",");
    if (through.status !== 200 || keys(through.json) !== keys(board.json)) wrong.push("the scoreboard through the lane answered " + through.status + " with keys " + keys(through.json) + ", the engine's are " + keys(board.json));
    else seen.push("/shadow-scoreboard/scoreboard keys " + Object.keys(board.json).length);
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("lane equals engine for " + seen.join(", "));
});
