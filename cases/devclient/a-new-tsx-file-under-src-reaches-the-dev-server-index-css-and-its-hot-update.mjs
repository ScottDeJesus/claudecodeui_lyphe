// protects: vite-plugins/styleChain.js, src/index.css, vite.config.js, .verify/lib/vite-scratch.config.mjs
// writes: none
//
// A scratch dev Vite on the client's real config (.verify/lib/vite-scratch.config.mjs, its stylesheet chain included), on a free
// port and a cache folder of its own, its /src/index.css served once -> a new .tsx file in a scratch folder under src/ using a
// never-seen arbitrary class is created, then edited to add a second -> within 8 s of each, /src/index.css serves the class and
// the HMR socket carries an update naming /src/index.css, with no touch of index.css. Before the fix @tailwindcss/vite watched
// only the files its scan found when the sheet was built, so a new file never rebuilt the sheet (card: new screens drawn without
// their newest styling). When the sheet lacks the class, the case invalidates index.css by hand: the class then showing proves the
// server could have served it (BROKEN); not showing means the scan never saw the file (CANNOT RUN). The scratch folder is removed.

import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = "/home/lyphe/.claude/claudecodeui_lyphe";
const STYLE = "vite-plugins/styleChain.js";
const ENTRY = "src/index.css";
const WRAPPER = ".verify/lib/vite-scratch.config.mjs";
const SOURCE_LINE = '@source "./**/*.{js,ts,jsx,tsx}";';
const CACHE_PREFIX = path.join(os.tmpdir(), "scratch-vite-new-source-");
const SOURCE_PREFIX = path.join(ROOT, "src", "case-scratch-new-source-");
const WAIT_MS = 8000;

const firstLine = (e) => String((e && e.message) || e).split("\n")[0].slice(0, 200);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nonce = () => String(1000000 + Math.floor(Math.random() * 8999999));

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

async function until(test, ms) {
  const end = Date.now() + ms;
  for (;;) {
    if (await test()) return true;
    if (Date.now() > end) return false;
    await sleep(250);
  }
}

runCase(async (t) => {
  const wrong = [];
  const entryText = fs.readFileSync(path.join(ROOT, ENTRY), "utf8");
  if (!entryText.split("\n").some((l) => l.trim() === SOURCE_LINE)) wrong.push(ENTRY + ": no longer declares " + SOURCE_LINE + ", so a new .tsx under src/ is not one of the sheet's sources");

  let vite;
  try { vite = await import("vite"); } catch (e) { return cannotRun("the repo's Vite would not import — " + firstLine(e)); }
  const cache = fs.mkdtempSync(CACHE_PREFIX);
  t.defer(() => { if (cache.startsWith(CACHE_PREFIX)) fs.rmSync(cache, { recursive: true, force: true }); });
  process.env.CERBERUS_SCRATCH_VITE_CACHE = cache;
  const port = await freePort();
  const made = await within(vite.createServer({
    configFile: path.join(ROOT, WRAPPER), root: ROOT, mode: "development", logLevel: "silent", clearScreen: false,
    server: { host: "127.0.0.1", port, strictPort: true, hmr: { protocol: "ws", host: "127.0.0.1", clientPort: port } },
  }), 60000);
  if (!made.ok) return cannotRun(WRAPPER + ": the scratch server was not created — " + made.said);
  const server = made.value;
  t.defer(() => server.close());
  const up = await within(server.listen(), 30000);
  if (!up.ok) return cannotRun(WRAPPER + ": the scratch server did not listen on " + port + " — " + up.said);
  const origin = "http://127.0.0.1:" + port;

  const sheet = async () => { const r = await fetch(origin + "/src/index.css"); return { ok: r.ok, status: r.status, body: await r.text() }; };
  const first = await within(sheet(), 120000);
  if (!first.ok || !first.value.ok) return cannotRun("the scratch server did not serve /src/index.css — " + (first.said ?? first.value.status));

  const updates = [];
  const token = server.config.webSocketToken;
  const ws = new WebSocket("ws://127.0.0.1:" + port + "/" + (token ? "?token=" + encodeURIComponent(token) : ""), "vite-hmr");
  t.defer(() => { try { ws.close(); } catch {} });
  const opened = await within(new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("the HMR socket errored")); }), 10000);
  if (!opened.ok) return cannotRun("the scratch server's HMR socket did not open — " + opened.said);
  ws.onmessage = (e) => {
    try {
      const m = JSON.parse(String(e.data));
      if (m.type === "update") for (const u of m.updates ?? []) updates.push(u.path);
      else if (m.type === "full-reload") updates.push("full-reload");
    } catch {}
  };

  const dir = fs.mkdtempSync(SOURCE_PREFIX);
  t.defer(() => { if (path.basename(dir).startsWith(path.basename(SOURCE_PREFIX)) && dir.startsWith(SOURCE_PREFIX)) fs.rmSync(dir, { recursive: true, force: true }); });
  const seen = new Set();
  const note = (f) => seen.add(path.resolve(f));
  server.watcher.on("add", note);
  server.watcher.on("change", note);
  // The watcher may still be crawling the repo: a sentinel (no @source extension) is written until the watcher reports one.
  let ready = false;
  for (let i = 0; i < 60 && !ready; i++) {
    const sentinel = path.join(dir, "ready-" + i + ".txt");
    fs.writeFileSync(sentinel, "ready\n");
    ready = await until(async () => seen.has(sentinel), 1000);
  }
  if (!ready) return cannotRun("the scratch server's file watcher reported no file written under " + path.relative(ROOT, dir) + " in 60 s");

  const graph = server.environments?.client?.moduleGraph ?? server.moduleGraph;
  const file = path.join(dir, "Probe.tsx");
  const stage = async (label, classes, mark) => {
    if ((await sheet()).body.includes(mark)) return cannotRun("/src/index.css already carries " + mark + " before the " + label);
    updates.length = 0;
    fs.writeFileSync(file, "export default function Probe() {\n  return <div className=\"" + classes + "\" />\n}\n");
    if (!(await until(async () => seen.has(file), 10000))) return cannotRun("the scratch server's watcher never reported the " + label + " of " + path.relative(ROOT, file));
    const served = await until(async () => (await sheet()).body.includes(mark), WAIT_MS);
    await sleep(300);
    const hot = updates.includes("/src/index.css");
    if (!served) {
      for (const m of graph.getModulesByFile(path.join(ROOT, ENTRY)) ?? []) graph.invalidateModule(m);
      if (!(await sheet()).body.includes(mark)) return cannotRun("the scratch server's Tailwind scan never saw " + mark + " in " + path.relative(ROOT, file) + ", even with index.css invalidated by hand");
      wrong.push(STYLE + ": after the " + label + " of a src/ .tsx using " + mark + ", /src/index.css lacked it for " + WAIT_MS / 1000 + " s (it showed at once when the case invalidated index.css by hand) — nothing marks index.css stale");
    }
    if (!hot) wrong.push(STYLE + ": the " + label + " of a src/ .tsx sent no HMR update naming /src/index.css (the socket carried: " + (updates.length ? updates.slice(0, 4).join(", ") : "nothing") + ")");
    return null;
  };

  const a = nonce();
  const stopA = await stage("creation", "w-[" + a + "px]", a + "px");
  if (stopA) return stopA;
  let b = nonce();
  while (b === a) b = nonce();
  const stopB = await stage("edit", "w-[" + a + "px] h-[" + b + "px]", b + "px");
  if (stopB) return stopB;

  if (wrong.length) return broken(wrong.join("; "));
  return held("a new src/ .tsx and its edit each reached /src/index.css (" + a + "px, " + b + "px) within " + WAIT_MS / 1000 + " s with an HMR update naming /src/index.css; " + ENTRY + " declares " + SOURCE_LINE);
});
