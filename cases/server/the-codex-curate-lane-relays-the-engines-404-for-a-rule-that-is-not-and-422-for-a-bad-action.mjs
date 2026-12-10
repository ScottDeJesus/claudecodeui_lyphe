// protects: server/index.ts, server/modules/proving-views/, server/shared/shadow-connector-lane-router.ts, /opt/shadow-connector/api/codex_curate.py
// writes: none
//
// The curate row is a money path: every committed flip announces codex.rule_curated and re-prices bills. So it is proven only
// with the two refusals, which commit nothing: a fresh random uuid that is no rule (shadow-connector's own 404
// codex_curate_not_found, passed through the lane) and a bad action (its own 422 codex_curate_bad_action). No real rule id is
// ever sent. A 5xx carrying only the lane's { error } means the connector is down: that cannot run, never a finding.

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

import { randomUUID } from "node:crypto";

runCase(async () => {
  const wrong = [];
  const ghost = randomUUID();
  const none = await api(LANE + "/codex-review/curate", { method: "POST", body: { rule_id: ghost, action: "approve" } });
  if (laneDown(none)) return cannotRun("the lane could not reach shadow-connector (" + none.status + " " + none.json.error + ")");
  if (none.status !== 404 || !String(none.text).includes("codex_curate_not_found")) wrong.push("a rule that is not answered " + none.status + " " + cut(none) + ", not the engine's 404 codex_curate_not_found");
  const bad = await api(LANE + "/codex-review/curate", { method: "POST", body: { rule_id: randomUUID(), action: "nope" } });
  if (bad.status !== 422 || !String(bad.text).includes("codex_curate_bad_action")) wrong.push("a bad action answered " + bad.status + " " + cut(bad) + ", not the engine's 422 codex_curate_bad_action");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("no such rule: 404 " + cut(none) + " | bad action: 422 " + cut(bad));
});
