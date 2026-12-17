// protects: server/modules/settings/settings.routes.ts, server/modules/settings/settings.service.ts, server/modules/settings/single-session-switches.ts
// writes: none
// Usage-saving mode's switches are the server's to read for Settings → Agents: GET /api/settings/single-session is behind sign-in, 401 with no
// token, and with the checks token answers exactly the seven booleans readSingleSessionSwitches carries (master, cards, inline, auto, and
// cardsLive, inlineLive, autoLive), each live key equal to the master AND its stored key, all of them what the house's
// plan_runner.single.switch reads from the operator's own flag files. Only the GET is made: nothing is written.
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { api, apiWithNoToken } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const ROUTE = "/api/settings/single-session";
const KEYS = ["auto", "autoLive", "cards", "cardsLive", "inline", "inlineLive", "master"];
const PY = 'import json;from plan_runner.single import switch;print(json.dumps([switch.on(),switch.on("cards"),switch.on("inline"),switch.on("auto")]))';

runCase(async () => {
  const signedOut = await apiWithNoToken(ROUTE, { judge401: false });
  if (signedOut.status !== 401) return broken("GET " + ROUTE + " with no token answered " + signedOut.status + ", not 401");
  const first = await api(ROUTE);
  if (first.status !== 200) return broken("GET " + ROUTE + " with the checks token answered " + first.status + ", not 200");
  const body = first.json;
  if (body === null || typeof body !== "object" || Array.isArray(body)) return broken("GET " + ROUTE + " answered a body that is not a JSON object");
  const wrong = [];
  const keys = Object.keys(body).sort().join(",");
  if (keys !== KEYS.join(",")) wrong.push("the keys " + keys + ", not " + KEYS.join(","));
  for (const k of KEYS) if (typeof body[k] !== "boolean") wrong.push(k + " is " + JSON.stringify(body[k]) + ", not a boolean");
  for (const s of ["cards", "inline", "auto"]) if (body[s + "Live"] !== (body.master === true && body[s] === true)) wrong.push(s + "Live is " + JSON.stringify(body[s + "Live"]) + " while master is " + body.master + " and " + s + " is " + body[s]);
  const env = { ...process.env, PYTHONPATH: path.join(os.homedir(), ".claude", "hooks") };
  delete env.SINGLE_SESSION_FLAG_DIR;
  const ran = spawnSync("python3", ["-c", PY], { encoding: "utf8", timeout: 60000, env });
  if (ran.status !== 0) wrong.push("the house's switch.on() would not run: " + String(ran.stderr).trim().split("\n").pop());
  else {
    const [m, c, i, a] = JSON.parse(String(ran.stdout).trim().split("\n").pop());
    const want = { master: m, cardsLive: c, inlineLive: i, autoLive: a };
    for (const [k, v] of Object.entries(want)) if (body[k] !== v) wrong.push(k + " is " + body[k] + " in the answer and " + v + " in the house's own reading of the operator's flag files");
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 900));
  return held("GET " + ROUTE + ": 401 with no token; 200 with the seven booleans, live keys derived, matching the house's reading (master " + body.master + ")");
});