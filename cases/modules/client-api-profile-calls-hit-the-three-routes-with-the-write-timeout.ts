// protects: src/shared/api.ts, src/shared/constants.ts
// writes: none
//
// THE CLIENT'S WIRE TO THE PROFILE ROUTES (agent-chain-profiles seam 4). `api.agentLaunch.saveProfile(name, replace)` is
// PUT /api/agent-launch/profiles with {name, replace}; `loadProfile(name)` and `deleteProfile(name)` are POST /profiles/load and
// /profiles/delete with {name}; each carries a deadline (AGENT_LAUNCH_WRITE_TIMEOUT_MS) and the name rides in the body, never the
// URL. `AGENT_LAUNCH_PROFILES_SAVING` is '@profiles'. A stand-in fetch records each request; no server is reached.

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

runCase(async () => {
  const seen: Array<{ url: string; method: string; body: unknown; signal: boolean }> = [];
  const store = new Map<string, string>();
  (globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  (globalThis as any).fetch = async (url: unknown, init: any = {}) => {
    seen.push({ url: String(url), method: init.method ?? "GET", body: init.body ? JSON.parse(init.body) : undefined, signal: Boolean(init.signal) });
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
  };
  let api: any;
  let constants: any;
  try {
    api = (await import("../../src/shared/api.ts")).api;
    constants = await import("../../src/shared/constants.ts");
  } catch (error) {
    return cannotRun(`src/shared/api.ts would not load here: ${String((error as Error).message).split("\n")[0]}`);
  }
  const wrong: string[] = [];
  if (typeof api.agentLaunch?.saveProfile !== "function" || typeof api.agentLaunch?.loadProfile !== "function" || typeof api.agentLaunch?.deleteProfile !== "function") {
    return broken("api.agentLaunch lacks saveProfile, loadProfile or deleteProfile");
  }
  const name = "Night / shift?&#";
  await api.agentLaunch.saveProfile(name, true);
  await api.agentLaunch.saveProfile(name, false);
  await api.agentLaunch.loadProfile(name);
  await api.agentLaunch.deleteProfile(name);
  const want: Array<[string, string, unknown]> = [
    ["PUT", "/api/agent-launch/profiles", { name, replace: true }],
    ["PUT", "/api/agent-launch/profiles", { name, replace: false }],
    ["POST", "/api/agent-launch/profiles/load", { name }],
    ["POST", "/api/agent-launch/profiles/delete", { name }],
  ];
  want.forEach(([method, tail, body], i) => {
    const got = seen[i];
    if (!got || got.method !== method || !got.url.endsWith(tail) || JSON.stringify(got.body) !== JSON.stringify(body)) wrong.push(`call ${i + 1} sent ${got ? `${got.method} ${got.url} ${JSON.stringify(got.body)}` : "nothing"}, not ${method} ${tail} ${JSON.stringify(body)}`);
    else if (!got.signal) wrong.push(`call ${i + 1} carried no deadline`);
  });
  if (constants.AGENT_LAUNCH_PROFILES_SAVING !== "@profiles") wrong.push(`AGENT_LAUNCH_PROFILES_SAVING is ${JSON.stringify(constants.AGENT_LAUNCH_PROFILES_SAVING)}, not '@profiles'`);
  if (wrong.length > 0) return broken(wrong.join("; ").slice(0, 900));
  return held("saveProfile PUT {name, replace}, loadProfile and deleteProfile POST {name} to their routes, the name only in the body, each with a deadline; the held word is '@profiles'");
});
