// The crew switch is the dispatcher's, relayed (modular-pipelines--settings-row phase 3): GET /api/settings/pipeline-crew is behind
// sign-in and answers exactly { by, picks }: by the word `dispatcher pipeline switch --json` prints now, picks null or two whole
// numbers with same <= recorded. No answer carries the flag's path (INV-5703: the server keeps no copy of it). A PUT whose by is neither
// word is a 400, refused before the dispatcher is asked, so the live switch reads the same word after it. Nothing is written: the only
// PUT sent is the one the server must refuse.
//
// protects: server/modules/settings/settings.routes.ts, server/modules/settings/settings.service.ts, server/modules/settings/pipeline-crew.ts
// writes: none

import { execFileSync } from "node:child_process";
import os from "node:os";
import { api, apiWithNoToken } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const ROUTE = "/api/settings/pipeline-crew";
const WORDS = ["odysseus", "script"];

function liveWord() {
  const out = execFileSync(os.homedir() + "/.claude/scripts/dispatcher", ["pipeline", "switch", "--json"], { encoding: "utf8", timeout: 30000 });
  return JSON.parse(out).crew_by;
}

function wrongWith(body) {
  if (body === null || typeof body !== "object" || Array.isArray(body)) return "a body that is not a JSON object: " + JSON.stringify(body).slice(0, 160);
  const keys = Object.keys(body).sort().join(",");
  if (keys !== "by,picks") return "the keys " + (keys || "(none)") + ", not by and picks";
  if (!WORDS.includes(body.by)) return "by " + JSON.stringify(body.by) + ", not odysseus or script";
  if (body.picks !== null) {
    const p = body.picks;
    if (typeof p !== "object" || Object.keys(p).sort().join(",") !== "recorded,same") return "picks " + JSON.stringify(p) + ", not null or { recorded, same }";
    if (!Number.isInteger(p.recorded) || !Number.isInteger(p.same) || p.recorded < 0 || p.same < 0 || p.same > p.recorded) return "picks " + JSON.stringify(p) + ", not two whole numbers with same <= recorded";
  }
  if (/\/|\.flag/.test(JSON.stringify(body))) return "a body that carries a path: " + JSON.stringify(body);
  return null;
}

runCase(async () => {
  const signedOut = await apiWithNoToken(ROUTE, { judge401: false });
  if (signedOut.status !== 401) return broken("GET " + ROUTE + " with no token answered " + signedOut.status + ", not 401");
  const before = liveWord();
  const read = await api(ROUTE);
  if (read.status !== 200) return broken("GET " + ROUTE + " answered " + read.status + ", not 200: " + String(read.text).slice(0, 120));
  const wrong = wrongWith(read.json);
  if (wrong !== null) return broken("GET " + ROUTE + " answered " + wrong);
  if (read.json.by !== before) return broken("GET " + ROUTE + " answered by " + read.json.by + " while the dispatcher's switch reads " + before);
  const refused = await api(ROUTE, { method: "PUT", body: { by: "nobody" } });
  if (refused.status !== 400) return broken("PUT " + ROUTE + " { by: nobody } answered " + refused.status + ", not 400");
  const after = liveWord();
  if (after !== before) return broken("the switch read " + before + " before a refused PUT and " + after + " after it");
  return held("GET " + ROUTE + ": 401 signed out, 200 { by: " + read.json.by + ", picks: " + JSON.stringify(read.json.picks) + " } matching the dispatcher; PUT nobody 400, the switch still " + after);
});
