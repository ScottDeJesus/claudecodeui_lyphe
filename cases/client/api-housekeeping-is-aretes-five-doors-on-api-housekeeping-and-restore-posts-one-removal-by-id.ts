// protects: src/shared/api.ts
// writes: none
//
// THE HOUSEKEEPING LINE'S DOORS ARE ARETE'S, ON ITS OWN MOUNT (housekeeping-tab, phase 7, seam J). api.housekeeping holds every door
// api.arete holds (picture, settings, go, stop, judge), each asking the same verb with the same body on /api/housekeeping where hers
// asks /api/arete, and one more, restore(id): one authenticated POST /api/housekeeping/removals/<id>/restore, the Bring back press's
// door. api.arete holds no restore: only the file-sweep line removes files. The browser globals api.ts reads are stubbed in this
// process before it loads; nothing leaves the process.

import { broken, held, runCase } from "../lib/case.mjs";

const TOKEN = "case-token-housekeeping-doors";
const FIVE = ["picture", "settings", "go", "stop", "judge"];
const ARGS: Record<string, unknown[]> = { settings: [{ minutes: 60, include: ["src/**"], exclude: ["**/*.lock"] }], stop: [{ now: true }], judge: [41] };

type Call = { url: string; method: string; body: string | null; authorization: string | null };

runCase(async () => {
  const store = new Map<string, string>([["auth-token", TOKEN]]);
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
  };
  const seen: Call[] = [];
  (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
    seen.push({ url: String(url), method: (init.method ?? "GET").toUpperCase(), body: typeof init.body === "string" ? init.body : null, authorization: new Headers(init.headers ?? {}).get("Authorization") });
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  };

  // Loaded in the body, after the stubs: a module that will not load ends the case CANNOT RUN.
  const { api } = await import("../../src/shared/api.ts");
  const arete = (api as any).arete;
  const lane = (api as any).housekeeping;
  if (!arete || typeof arete !== "object") return broken("api.arete is not a lane");
  if (!lane || typeof lane !== "object") return broken("api.housekeeping is not a lane");

  const ask = async (door: (...a: unknown[]) => unknown, args: unknown[]): Promise<Call[]> => {
    const before = seen.length;
    await door(...args);
    return seen.slice(before);
  };
  const wrong: string[] = [];
  const doors = Object.keys(arete).filter((k) => typeof arete[k] === "function");
  for (const name of FIVE) if (!doors.includes(name)) wrong.push("api.arete holds no " + name + " door");
  for (const name of doors) {
    if (typeof lane[name] !== "function") { wrong.push("api.housekeeping holds no " + name + " door"); continue; }
    const args = ARGS[name] ?? [];
    const hers = await ask(arete[name], args);
    const ours = await ask(lane[name], args);
    if (hers.length !== 1 || ours.length !== 1) { wrong.push(name + ": " + hers.length + " request(s) on api.arete and " + ours.length + " on api.housekeeping, not one each"); continue; }
    const want = hers[0].url.replace(/^\/api\/arete(?=[/?]|$)/, "/api/housekeeping");
    if (want === hers[0].url) wrong.push(name + ": api.arete asks " + hers[0].url + ", not a path on /api/arete");
    if (ours[0].url !== want) wrong.push(name + ": api.housekeeping asks " + ours[0].url + ", not " + want);
    if (ours[0].method !== hers[0].method) wrong.push(name + ": " + ours[0].method + " on housekeeping, " + hers[0].method + " on arete");
    if (ours[0].body !== hers[0].body) wrong.push(name + ": body " + ours[0].body + " on housekeeping, " + hers[0].body + " on arete");
    if (ours[0].authorization !== "Bearer " + TOKEN) wrong.push(name + ": Authorization " + ours[0].authorization);
  }
  if (typeof lane.restore !== "function") wrong.push("api.housekeeping holds no restore door");
  else {
    const calls = await ask(lane.restore, [17]);
    if (calls.length !== 1) wrong.push("restore(17): " + calls.length + " requests, not 1");
    else {
      if (calls[0].url !== "/api/housekeeping/removals/17/restore") wrong.push("restore(17) asks " + calls[0].url + ", not /api/housekeeping/removals/17/restore");
      if (calls[0].method !== "POST") wrong.push("restore(17) is a " + calls[0].method + ", not a POST");
      if (calls[0].authorization !== "Bearer " + TOKEN) wrong.push("restore(17): Authorization " + calls[0].authorization);
    }
  }
  if ("restore" in arete) wrong.push("api.arete holds a restore door; Bring back is the housekeeping line's alone");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("api.housekeeping asks each of api.arete's " + doors.length + " doors (" + doors.join(", ") + ") with the same verb and body on /api/housekeeping; restore(17) is one authenticated POST /api/housekeeping/removals/17/restore; api.arete holds no restore");
});
