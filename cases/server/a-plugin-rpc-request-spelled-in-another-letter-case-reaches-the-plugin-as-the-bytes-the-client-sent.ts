// protects: server/modules/plugins/plugin-rpc-path.ts, server/index.ts, server/modules/plugins/plugins.routes.ts, cases/lib/plugin_rpc_rig.ts
// writes: none
//
// Express matches a route's path without regard to letter case, so /API/plugins/x/rpc/y and /api/plugins/x/RPC/y reach the plugin
// router like the lower-case spelling. The body parsers must leave those requests unread too, or the proxy pipes an already consumed
// stream under a content-length and the plugin waits for bytes that never come. A SECOND server booted from server/index.ts on a free
// port over a scratch HOME with one echoing plugin and a read-only copy of the live auth database (its jwt secret signs the token); a
// client POSTs the json body of the rig to the two spellings and each must reach the plugin byte for byte. The server is killed by the
// pid the case started and its scratch folder removed when the case ends.

import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { send, SENT, type Defer } from "../lib/plugin_rpc_rig.ts";

const REPO = new URL("../../", import.meta.url).pathname;
const BOOT_LIMIT_MS = 120000;
const PREFIX = "scratch-plugin-rpc-";
const PLUGIN_SERVER = `const http = require("http");
http.createServer((req, res) => {
  const parts = [];
  req.on("data", (d) => parts.push(d));
  req.on("end", () => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ method: req.method, url: req.url, contentType: req.headers["content-type"] || null,
      contentLength: req.headers["content-length"] || null, transferEncoding: req.headers["transfer-encoding"] || null,
      secret: null, bodyHex: Buffer.concat(parts).toString("hex") }));
  });
}).listen(0, "127.0.0.1", function () { console.log(JSON.stringify({ ready: true, port: this.address().port })); });
`;
const MINT = `import sqlite3, json, hmac, hashlib, base64, time, sys
conn = sqlite3.connect(sys.argv[1])
secret = conn.execute("select value from app_config where key='jwt_secret'").fetchone()[0].encode()
uid, uname = conn.execute('select id, username from users order by id limit 1').fetchone()
enc = lambda d: base64.urlsafe_b64encode(json.dumps(d, separators=(',', ':')).encode()).rstrip(b'=')
now = int(time.time())
head = enc({'alg': 'HS256', 'typ': 'JWT'}); body = enc({'userId': uid, 'username': uname, 'iat': now, 'exp': now + 3600})
sig = base64.urlsafe_b64encode(hmac.new(secret, head + b'.' + body, hashlib.sha256).digest()).rstrip(b'=')
print((head + b'.' + body + b'.' + sig).decode())
`;
const COPY = `import sqlite3, sys
src = sqlite3.connect('file:' + sys.argv[1] + '?mode=ro', uri=True); dst = sqlite3.connect(sys.argv[2]); src.backup(dst); dst.close()
`;

const freePort = () => new Promise<number>((resolve, reject) => {
  const s = net.createServer();
  s.listen(0, "127.0.0.1", () => { const p = (s.address() as any).port; s.close(() => resolve(p)); });
  s.on("error", reject);
});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

runCase(async (t: Defer) => {
  const realHome = os.homedir();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX));
  t.defer(() => { if (path.basename(tmp).startsWith(PREFIX) && path.dirname(tmp) === os.tmpdir()) fs.rmSync(tmp, { recursive: true, force: true }); });
  const home = path.join(tmp, "home");
  const plugin = path.join(home, ".claude-code-ui", "plugins", "echoplug");
  fs.mkdirSync(plugin, { recursive: true });
  fs.writeFileSync(path.join(plugin, "manifest.json"), JSON.stringify({ name: "echoplug", displayName: "Echo", version: "1.0.0", description: "case", author: "case", icon: "Puzzle", type: "module", slot: "tab", entry: "index.js", server: "server.js" }));
  fs.writeFileSync(path.join(plugin, "index.js"), "export function mount() {}\n");
  fs.writeFileSync(path.join(plugin, "server.js"), PLUGIN_SERVER);
  const authDb = path.join(tmp, "auth.db");
  execFileSync("python3", ["-I", "-c", COPY, path.join(realHome, ".cloudcli", "auth.db"), authDb]);
  const token = execFileSync("python3", ["-I", "-c", MINT, authDb], { encoding: "utf8" }).trim();
  const port = await freePort();
  const log = fs.openSync(path.join(tmp, "server.log"), "w");
  const child = spawn(path.join(REPO, "node_modules/.bin/tsx"), ["--tsconfig", "server/tsconfig.json", "server/index.ts"], {
    cwd: REPO, stdio: ["ignore", log, log],
    env: { ...process.env, HOME: home, SERVER_PORT: String(port), DATABASE_PATH: authDb, CLOUDCLI_LOCAL_SERVER_MARKER: path.join(tmp, "marker.json"),
      CLOUDCLI_SESSIONS_DIR: path.join(tmp, "sessions"), KANBAN_DISPATCH_LANE: "off", DISPATCHER_HOME: path.join(tmp, "dispatcher"),
      CERBERUS_DB_PATH: path.join(tmp, "cerberus.db"), CERBERUS_KEY_PATH: path.join(tmp, "cerberus.key"), CERBERUS_LISTEN: "127.0.0.1:0" },
  });
  const pid = child.pid;
  t.defer(() => { if (typeof pid === "number" && pid > 1) { try { process.kill(pid, "SIGTERM"); } catch { /* already gone */ } } });
  let exited: number | null = null;
  child.on("exit", (code) => { exited = code ?? -1; });
  const started = Date.now();
  for (;;) {
    if (exited !== null) return broken(`the case's own server exited ${exited} before answering: ${fs.readFileSync(path.join(tmp, "server.log"), "utf8").slice(-300)}`);
    if (Date.now() - started > BOOT_LIMIT_MS) return broken("the case's own server did not answer /health in 120 s");
    try { const r = await send(port, "/health", "GET", {}); if (r.status === 200) break; } catch { /* not listening yet */ }
    await sleep(500);
  }
  const sent = SENT[0];
  const want = Buffer.concat(sent.chunks).toString("hex");
  const bad: string[] = [];
  for (const spelling of ["/API/plugins/echoplug/rpc/echo", "/api/plugins/echoplug/RPC/echo"]) {
    try {
      const got = await send(port, spelling, "POST", { authorization: `Bearer ${token}` }, sent);
      if (got.seen?.bodyHex !== want) bad.push(`${spelling}: status ${got.status}, plugin got ${got.seen ? got.seen.bodyHex.length / 2 : "no"} bytes of ${want.length / 2}`);
    } catch (e: any) { bad.push(`${spelling}: ${e.message}`); }
  }
  if (bad.length) return broken(`server/modules/plugins/plugin-rpc-path.ts (the parser guard matches /api/plugins/:name/rpc case-sensitively, the router does not): ${bad.join(" | ")}`);
  return held("both spellings reached the plugin byte for byte");
});
