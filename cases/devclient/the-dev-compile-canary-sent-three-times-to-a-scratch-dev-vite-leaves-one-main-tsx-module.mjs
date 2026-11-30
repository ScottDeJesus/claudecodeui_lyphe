// protects: warden/src/probe-kinds/http.mjs, vite-plugins/styleChain.js, vite.config.js, .verify/lib/vite-scratch.config.mjs, cases/server/eis1-definition-holds-the-four-keeper-checks-as-written-beside-cloudcli-http-ok.mjs
// writes: none
//
// A scratch dev Vite on the client's real config (.verify/lib/vite-scratch.config.mjs, its stylesheet chain included), on a free
// port and a cache folder of its own -> the warden's http kind sends eis1's live cloudcli/dev-client.compiles path three times
// (its {nonce} alone in t=, as eis-app/dev.compiles' is), then /src/index.css?t={nonce} three times -> the module graph holds
// exactly one /src/main.tsx and one /src/index.css module. A t= Vite does not strip becomes a module per request, kept for the
// life of the server (the leak of 2026-11-30: ~1,440 main.tsx modules a day on :5183). Reads eis1's definition with the checks token.

import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

import { api } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = "/home/lyphe/.claude/claudecodeui_lyphe";
const HERE = import.meta.url;
const KIND = "warden/src/probe-kinds/http.mjs";
const KIND_FILE = new URL("../../" + KIND, HERE);
const STYLE = "vite-plugins/styleChain.js";
const EIS1_PIN = "cases/server/eis1-definition-holds-the-four-keeper-checks-as-written-beside-cloudcli-http-ok.mjs";
const WRAPPER = ".verify/lib/vite-scratch.config.mjs";
const PREFIX = path.join(os.tmpdir(), "scratch-vite-canary-");
const CANARIES = ["cloudcli/dev-client.compiles", "eis-app/dev.compiles"];
const RUNS = 3;

const firstLine = (e) => String((e && e.message) || e).split("\n")[0].slice(0, 200);
const fieldOf = (probe, name) => probe?.[name] ?? probe?.spec?.[name];

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => { const port = s.address().port; s.close(() => resolve(port)); });
  });
}

async function within(p, ms) {
  let timer;
  const r = await Promise.race([
    p.then((v) => ({ ok: true, value: v }), (e) => ({ ok: false, said: "threw " + firstLine(e) })),
    new Promise((resolve) => { timer = setTimeout(() => resolve({ ok: false, said: "did not finish in " + ms / 1000 + " s" }), ms); }),
  ]);
  clearTimeout(timer);
  return r;
}

runCase(async (t) => {
  const wrong = [];
  const definition = await api("/api/cerberus/definitions/eis1");
  if (definition.status !== 200) return cannotRun("GET /api/cerberus/definitions/eis1 answered " + definition.status);
  const urls = new Map();
  for (const service of definition.json?.services ?? []) for (const probe of service.probes ?? []) if (CANARIES.includes(probe.key)) urls.set(probe.key, fieldOf(probe, "url"));
  for (const key of CANARIES) {
    const url = urls.get(key);
    if (typeof url !== "string" || !URL.canParse(url)) { wrong.push(EIS1_PIN + ": eis1's " + key + " has no url (" + JSON.stringify(url) + ")"); continue; }
    if (url.split("{nonce}").length !== 2 || new URL(url).searchParams.get("t") !== "{nonce}") wrong.push(EIS1_PIN + ": eis1's " + key + " sends " + url + ", its {nonce} not alone in a t= Vite strips");
  }
  const live = urls.get(CANARIES[0]);
  const canaryPath = typeof live === "string" && URL.canParse(live) ? live.slice(new URL(live).origin.length) : "/src/main.tsx?t={nonce}";

  const { run } = await import(KIND_FILE.href);
  let vite;
  try { vite = await import("vite"); } catch (e) { return cannotRun("the repo's Vite would not import — " + firstLine(e)); }
  const cache = fs.mkdtempSync(PREFIX);
  t.defer(() => { if (cache.startsWith(PREFIX)) fs.rmSync(cache, { recursive: true, force: true }); });
  process.env.CERBERUS_SCRATCH_VITE_CACHE = cache;
  const port = await freePort();
  const made = await within(vite.createServer({
    configFile: path.join(ROOT, WRAPPER), root: ROOT, mode: "development", logLevel: "silent", clearScreen: false,
    server: { host: "127.0.0.1", port, strictPort: true, hmr: false },
  }), 60000);
  if (!made.ok) return cannotRun(WRAPPER + ": the scratch server was not created — " + made.said);
  const server = made.value;
  t.defer(() => server.close());
  const up = await within(server.listen(), 30000);
  if (!up.ok) return cannotRun(WRAPPER + ": the scratch server did not listen on " + port + " — " + up.said);

  const origin = "http://127.0.0.1:" + port;
  const send = async (pathAndQuery) => {
    for (let i = 0; i < RUNS; i++) {
      const result = await run({ key: "case/canary", kind: "http", url: origin + pathAndQuery, timeout: 180 }, {});
      if (result.status !== "ok") return result.status + " (" + result.value + ")";
    }
    return null;
  };
  const graph = server.environments?.client?.moduleGraph ?? server.moduleGraph;
  const modulesOf = (re) => [...graph.urlToModuleMap.keys()].filter((u) => re.test(u));

  const mainFailed = await send(canaryPath);
  const mains = modulesOf(/^\/src\/main\.tsx(\?|$)/);
  if (mainFailed) wrong.push(KIND + ": a run of " + canaryPath + " on the scratch Vite ended " + mainFailed);
  else if (mains.length !== 1) wrong.push(KIND + ": " + RUNS + " runs of " + canaryPath + " left " + mains.length + " main.tsx modules (" + mains.slice(0, 2).join(", ") + ")");

  const cssFailed = await send("/src/index.css?t={nonce}");
  const sheets = modulesOf(/^\/src\/index\.css(\?|$)/);
  if (cssFailed) wrong.push(STYLE + ": a run of /src/index.css?t={nonce} on the scratch Vite ended " + cssFailed);
  else if (sheets.length !== 1) wrong.push(STYLE + ": " + RUNS + " runs of /src/index.css?t={nonce} through the stylesheet chain left " + sheets.length + " index.css modules (" + sheets.slice(0, 2).join(", ") + ")");

  if (wrong.length) return broken(wrong.join("; "));
  return held(RUNS + " runs each of " + canaryPath + " and /src/index.css?t={nonce} left one module each (" + mains[0] + ", " + sheets[0] + "); both eis1 canaries carry {nonce} alone in t=");
});
