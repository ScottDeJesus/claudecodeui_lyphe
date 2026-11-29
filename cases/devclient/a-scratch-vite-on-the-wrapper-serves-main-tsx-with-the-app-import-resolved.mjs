// A scratch Vite created from .verify/lib/vite-scratch.config.mjs on a free port of its own with CERBERUS_SCRATCH_VITE_CACHE in a scratch folder -> GET /src/main.tsx -> it answers 200 with the @/App import rewritten to /src/App.tsx, never the import-analysis 'Failed to resolve import "@/App"' error.
//
// protects: .verify/lib/vite-scratch.config.mjs, vite.config.js
// writes: none
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = "/home/lyphe/.claude/claudecodeui_lyphe";
const WRAPPER = ".verify/lib/vite-scratch.config.mjs";
const PREFIX = path.join(os.tmpdir(), "scratch-vite-serve-");

const firstLine = (e) => String((e && e.message) || e).split("\n")[0].slice(0, 200);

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
  let vite;
  try { vite = await import("vite"); } catch (e) { return cannotRun("the repo's Vite would not import — " + firstLine(e)); }
  const cache = fs.mkdtempSync(PREFIX);
  t.defer(() => { if (cache.startsWith(PREFIX)) fs.rmSync(cache, { recursive: true, force: true }); });
  process.env.CERBERUS_SCRATCH_VITE_CACHE = cache;
  const port = await freePort();
  const made = await within(vite.createServer({
    configFile: path.join(ROOT, WRAPPER), root: ROOT, mode: "development", logLevel: "silent", clearScreen: false,
    server: { host: "127.0.0.1", port: port, strictPort: true, hmr: false },
  }), 60000);
  if (!made.ok) return broken(WRAPPER + ": the scratch server was not created — " + made.said);
  const server = made.value;
  t.defer(() => server.close());
  const up = await within(server.listen(), 30000);
  if (!up.ok) return broken(WRAPPER + ": the scratch server did not listen on " + port + " — " + up.said);
  const got = await within(fetch("http://127.0.0.1:" + port + "/src/main.tsx").then(async (r) => ({ status: r.status, body: await r.text() })), 180000);
  if (!got.ok) return broken(WRAPPER + ": GET /src/main.tsx " + got.said);
  const { status, body } = got.value;
  const failed = body.match(/Failed to resolve import[^\n]{0,60}/);
  if (status !== 200 || failed || !/\/src\/App\.tsx/.test(body)) {
    return broken(WRAPPER + ": GET /src/main.tsx answered " + status + (failed ? " with " + JSON.stringify(failed[0]) : "") + " — '@/App' was not resolved to /src/App.tsx");
  }
  return held("GET /src/main.tsx on the scratch Vite answered 200 with @/App resolved to /src/App.tsx");
});
