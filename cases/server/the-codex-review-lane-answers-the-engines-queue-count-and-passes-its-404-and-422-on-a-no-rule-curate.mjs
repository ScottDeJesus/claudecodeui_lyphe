// protects: server/modules/proving-views, server/shared/shadow-connector-lane-router.ts, server/index.ts
// writes: none
// With shadow-connector up → the lane is asked GET /api/proving-views/codex-review/queue and POST .../curate with a fresh uuid that is no rule, then with a bad action → the queue's count equals :8001's /api/codex-curate/queue count, and the two posts answer the engine's own 404 codex_curate_not_found and its 422, committing nothing. The two posts name a fresh random uuid that is no rule (the engine's 404) and a bad action (its 422): neither commits, neither announces.

import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { runCase, held, broken, cannotRun } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const API = "http://127.0.0.1:3011";
const ENGINE = "http://127.0.0.1:8001";
const LANE = "/api/proving-views/codex-review";

function token() {
  const require = createRequire(path.join(ROOT, "package.json"));
  const Database = require("better-sqlite3");
  const jwt = require("jsonwebtoken");
  const db = new Database(path.join(os.homedir(), ".cloudcli/auth.db"), { readonly: true });
  try {
    const user = db.prepare("SELECT id, username FROM users ORDER BY id LIMIT 1").get();
    const secret = db.prepare("SELECT value FROM app_config WHERE key = ?").get("jwt_secret").value;
    return jwt.sign({ userId: user.id, username: user.username }, secret, { expiresIn: "5m" });
  } finally { db.close(); }
}

async function ask(url, init = {}) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(30000) });
  const text = await r.text();
  let body = null; try { body = JSON.parse(text); } catch { body = text.slice(0, 120); }
  return { status: r.status, body };
}

runCase(async () => {
  let before;
  try { before = await ask(ENGINE + "/api/codex-curate/queue"); } catch (e) { return cannotRun("shadow-connector did not answer on :8001 — " + e.message); }
  if (before.status !== 200) return cannotRun("shadow-connector's own queue answered " + before.status);
  const H = { authorization: "Bearer " + token(), "content-type": "application/json" };
  const wrong = [];
  const lane = await ask(API + LANE + "/queue", { headers: H });
  const after = await ask(ENGINE + "/api/codex-curate/queue");
  const counts = [before.body?.count, after.body?.count];
  if (lane.status !== 200) wrong.push("lane queue answered " + lane.status + " " + JSON.stringify(lane.body).slice(0, 120));
  else if (!Array.isArray(lane.body?.rules) || !counts.includes(lane.body.count)) wrong.push("lane count " + lane.body?.count + " vs engine " + counts.join("/"));
  const ghost = crypto.randomUUID();
  const none = await ask(API + LANE + "/curate", { method: "POST", headers: H, body: JSON.stringify({ rule_id: ghost, action: "reset" }) });
  if (none.status !== 404 || !JSON.stringify(none.body).includes("codex_curate_not_found")) wrong.push("no-rule curate answered " + none.status + " " + JSON.stringify(none.body).slice(0, 120));
  const bad = await ask(API + LANE + "/curate", { method: "POST", headers: H, body: JSON.stringify({ rule_id: ghost, action: "approve-not-an-action" }) });
  if (bad.status !== 422) wrong.push("bad-action curate answered " + bad.status + " " + JSON.stringify(bad.body).slice(0, 120));
  if (wrong.length) return broken(wrong.join("; "));
  return held("lane count " + lane.body.count + " = engine's; no-rule curate 404 codex_curate_not_found; bad action 422");
});
