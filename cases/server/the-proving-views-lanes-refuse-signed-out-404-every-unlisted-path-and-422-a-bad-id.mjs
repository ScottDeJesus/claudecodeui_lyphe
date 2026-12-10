// protects: server/index.ts, server/modules/proving-views/, server/shared/shadow-connector-lane-router.ts
// writes: none
//
// The proving-views lanes open only their seven rows (INV-8633 rule 4). With no token a row is refused 401 (the mount's
// authenticateToken); a path or method no row lists — the engine's /api/bulletin-compare/ai-activated above all — is the lane's
// own 404 { error } naming its lane; an id that is not a lowercase uuid, in a path or in bulletin_id, is the lane's own 422
// { error }. None of these needs the engine. Read only.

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

const ODD = "5B0C1A2E-3D4F-4A5B-8C6D-7E8F9A0B1C2D";

runCase(async () => {
  const wrong = [];
  const out = await apiWithNoToken(LANE + "/bulletin-compare/carriers", { judge401: false });
  if (out.status !== 401) wrong.push("carriers with no token answered " + out.status + ", not 401");
  const notRows = [
    ["GET", "/bulletin-compare/ai-activated", "bulletin-compare"],
    ["GET", "/bulletin-compare/nothing", "bulletin-compare"],
    ["POST", "/bulletin-compare/carriers", "bulletin-compare"],
    ["GET", "/codex-review/curate", "codex-review"],
    ["POST", "/codex-review/queue", "codex-review"],
    ["GET", "/shadow-scoreboard/nothing", "shadow-scoreboard"],
  ];
  for (const [method, p, lane] of notRows) {
    const a = await api(LANE + p, method === "POST" ? { method, body: {} } : { method });
    const words = a.json && typeof a.json.error === "string" ? a.json.error : "";
    if (a.status !== 404 || !words.includes(lane)) wrong.push(method + " " + p + " answered " + a.status + " " + cut(a) + ", not the " + lane + " lane's own 404");
  }
  const badIds = ["/bulletin-compare/pdf/" + ODD, "/bulletin-compare/pdf/not-a-uuid", "/bulletin-compare/rules?bulletin_id=" + ODD, "/shadow-scoreboard/job/" + ODD];
  for (const p of badIds) {
    const a = await api(LANE + p);
    if (a.status !== 422 || !a.json || typeof a.json.error !== "string" || "detail" in a.json) wrong.push(p + " answered " + a.status + " " + cut(a) + ", not the lane's own 422");
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("401 signed out; " + notRows.length + " unlisted paths and methods the lane's own 404 (ai-activated among them); " + badIds.length + " bad ids the lane's own 422");
});
