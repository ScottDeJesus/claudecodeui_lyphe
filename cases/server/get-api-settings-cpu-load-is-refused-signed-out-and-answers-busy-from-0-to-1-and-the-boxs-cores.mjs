// How busy the box's CPU is now is the server's to read, for Autopilot's At work bench: GET /api/settings/cpu-load is behind
// sign-in, refused 401 with no token, and with the checks token answers exactly { busy, cores }: busy a number from 0 to 1 (the
// share of all the box's cores busy over the sample), cores the box's count, a whole number of at least 1. Read twice in a row,
// both answer the same shape (the second from the sample the first left). Nothing is written.
//
// protects: server/modules/settings/settings.routes.ts, server/modules/settings/settings.service.ts, server/modules/settings/cpu-limit.ts
// writes: none

import { api, apiWithNoToken } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const ROUTE = "/api/settings/cpu-load";

/** What is wrong with one answer's body, or null where it is { busy, cores } as promised. */
function wrongWith(body) {
  if (body === null || typeof body !== "object" || Array.isArray(body)) return "a body that is not a JSON object: " + JSON.stringify(body).slice(0, 120);
  const keys = Object.keys(body).sort().join(",");
  if (keys !== "busy,cores") return "the keys " + (keys || "(none)") + ", not busy and cores";
  if (typeof body.busy !== "number" || !Number.isFinite(body.busy) || body.busy < 0 || body.busy > 1) return "busy " + JSON.stringify(body.busy) + ", not a number from 0 to 1";
  if (!Number.isInteger(body.cores) || body.cores < 1) return "cores " + JSON.stringify(body.cores) + ", not a whole number of at least 1";
  return null;
}

runCase(async () => {
  const signedOut = await apiWithNoToken(ROUTE, { judge401: false });
  if (signedOut.status !== 401) return broken("GET " + ROUTE + " with no token answered " + signedOut.status + ", not 401");
  const first = await api(ROUTE);
  if (first.status !== 200) return broken("GET " + ROUTE + " with the checks token answered " + first.status + ", not 200");
  const firstWrong = wrongWith(first.json);
  if (firstWrong !== null) return broken("GET " + ROUTE + " answered " + firstWrong);
  const second = await api(ROUTE);
  if (second.status !== 200) return broken("a second GET " + ROUTE + " right after the first answered " + second.status + ", not 200");
  const secondWrong = wrongWith(second.json);
  if (secondWrong !== null) return broken("a second GET " + ROUTE + " answered " + secondWrong);
  if (second.json.cores !== first.json.cores) return broken("two reads in a row counted " + first.json.cores + " and then " + second.json.cores + " cores");
  return held("GET " + ROUTE + ": 401 with no token; 200 with the checks token, twice, busy " + first.json.busy.toFixed(2) + " then " + second.json.busy.toFixed(2) + " of " + first.json.cores + " cores");
});
