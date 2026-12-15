// protects: server/modules/self-hosted/qwen-colab-endpoint.ts, server/modules/self-hosted/index.ts
// writes: none
// The Qwen launch's window (ssd-context-store, interface E): qwenColabContextWindow() is QWEN_COLAB_CONTEXT_WINDOW when it
// is a positive whole number, else the window readQwenColabServedWindow() last read from GET <base>/v1/models
// (data[0].meta.n_ctx, a positive whole number), else 131072. A failed or odd read keeps what was there, never throws and
// ends within the 3 s bound. CLAUDE_CODE_AUTO_COMPACT_WINDOW (qwenColabLaunchEnv) and SUMMARIZE_CALL_TOKENS
// (qwenColabSummarizeEnv) follow it. Judged against loopback listeners this case starts and closes; nothing else touched.
import { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ENDPOINT = path.join(ROOT, "server/modules/self-hosted/qwen-colab-endpoint.ts");
const INDEX = path.join(ROOT, "server/modules/self-hosted/index.ts");
const DEFAULT_WINDOW = 131072;
const READ_BOUND_MS = 4500;

type Answer = { status?: number; body?: string; hang?: boolean };
const firstLine = (e: any) => String(e?.message ?? e).split("\n")[0].slice(0, 200);
const models = (nCtx: unknown) => JSON.stringify({ object: "list", data: [{ id: "case-model", meta: { n_ctx: nCtx } }] });

async function listen(answer: () => Answer) {
  const sockets = new Set<any>();
  const server = http.createServer((req, res) => {
    const a = answer();
    if (a.hang) return;
    if (req.url === "/health") { res.writeHead(200, { "content-type": "application/json" }); res.end('{"status":"ok"}'); return; }
    if (req.url !== "/v1/models") { res.writeHead(404); res.end(); return; }
    res.writeHead(a.status ?? 200, { "content-type": "application/json" });
    res.end(a.body ?? "");
  });
  server.on("connection", (s) => { sockets.add(s); s.on("close", () => sockets.delete(s)); });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as AddressInfo).port;
  const close = () => new Promise<void>((r) => { for (const s of sockets) s.destroy(); server.close(() => r()); });
  return { url: `http://127.0.0.1:${port}`, close };
}

runCase(async () => {
  delete process.env.QWEN_COLAB_CONTEXT_WINDOW;
  if (!existsSync(ENDPOINT)) return cannotRun("qwen-colab-endpoint.ts is not on disk");
  let m: any;
  try { m = await import(pathToFileURL(ENDPOINT).href); }
  catch (e) { return cannotRun("qwen-colab-endpoint.ts would not load: " + firstLine(e)); }
  if (typeof m.qwenColabLaunchEnv !== "function" || typeof m.qwenColabSummarizeEnv !== "function") {
    return cannotRun("qwen-colab-endpoint.ts exports no qwenColabLaunchEnv or qwenColabSummarizeEnv");
  }
  if (typeof m.readQwenColabServedWindow !== "function") {
    return broken("qwen-colab-endpoint.ts exports no readQwenColabServedWindow: a launch has no way to take its window from the server");
  }
  const wrong: string[] = [];
  if (!existsSync(INDEX) || !/\breadQwenColabServedWindow\b/.test(readFileSync(INDEX, "utf8"))) {
    wrong.push("self-hosted/index.ts does not re-export readQwenColabServedWindow (the folder is reached only through it)");
  }

  let answer: Answer = { status: 404, body: "" };
  const srv = await listen(() => answer);
  const gone = await listen(() => ({}));
  const deadUrl = gone.url;
  await gone.close();
  const seen: string[] = [];
  try {
    const windows = () => {
      const launch = m.qwenColabLaunchEnv({ PATH: process.env.PATH ?? "/usr/bin" }, m.QWEN_COLAB_DEFAULT_EFFORT);
      return { auto: Number(launch.CLAUDE_CODE_AUTO_COMPACT_WINDOW), sum: Number(m.qwenColabSummarizeEnv().SUMMARIZE_CALL_TOKENS) };
    };
    const read = async (label: string, url: string) => {
      process.env.QWEN_COLAB_BASE_URL = url;
      const t0 = Date.now();
      try { await m.readQwenColabServedWindow(); }
      catch (e) { wrong.push(`${label}: the read threw ${firstLine(e)}`); }
      const ms = Date.now() - t0;
      if (ms > READ_BOUND_MS) wrong.push(`${label}: the read took ${ms} ms, past the 3 s bound`);
      process.env.QWEN_COLAB_BASE_URL = srv.url;
    };
    const expect = (label: string, want: number) => {
      const w = windows();
      seen.push(`${label}=${w.auto}`);
      if (w.auto !== want) wrong.push(`${label}: CLAUDE_CODE_AUTO_COMPACT_WINDOW ${w.auto}, not ${want}`);
      return w;
    };

    process.env.QWEN_COLAB_BASE_URL = srv.url;
    expect("before any read", DEFAULT_WINDOW);
    answer = { body: models("524288") };
    await read("a string n_ctx before any good read", srv.url);
    expect("after a string n_ctx", DEFAULT_WINDOW);
    answer = { body: models(524288) };
    await read("n_ctx 524288", srv.url);
    const big = expect("after n_ctx 524288", 524288);
    answer = { body: models(65536) };
    await read("n_ctx 65536", srv.url);
    const small = expect("after n_ctx 65536", 65536);
    if (!(big.sum > 0 && big.sum <= 524288 && small.sum > 0 && Math.abs(big.sum / small.sum - 8) < 0.01)) {
      wrong.push(`SUMMARIZE_CALL_TOKENS does not follow the window: ${big.sum} at 524288, ${small.sum} at 65536`);
    }
    const odd: Array<[string, Answer]> = [
      ["n_ctx 0", { body: models(0) }],
      ["n_ctx -1", { body: models(-1) }],
      ["n_ctx 1.5", { body: models(1.5) }],
      ["n_ctx null", { body: models(null) }],
      ["an empty data list", { body: JSON.stringify({ data: [] }) }],
      ["a body that is not JSON", { body: "<html>busy</html>" }],
      ["a 500 carrying n_ctx 262144", { status: 500, body: models(262144) }],
      ["an answer that never comes", { hang: true }],
    ];
    for (const [label, a] of odd) {
      answer = a;
      await read(label, srv.url);
      expect(`after ${label}`, 65536);
    }
    await read("a closed port", deadUrl);
    expect("after a closed port", 65536);
    const envCases: Array<[string, number]> = [["200000", 200000], ["0", 65536], ["-5", 65536], ["1.5", 65536], ["abc", 65536], ["", 65536]];
    for (const [v, want] of envCases) {
      process.env.QWEN_COLAB_CONTEXT_WINDOW = v;
      expect(`QWEN_COLAB_CONTEXT_WINDOW=${JSON.stringify(v)}`, want);
    }
    delete process.env.QWEN_COLAB_CONTEXT_WINDOW;
  } finally {
    await srv.close();
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held(`the window was 131072 unread, took 524288 then 65536 from /v1/models, kept 65536 through ${10} failed or odd reads (none threw, each within 3 s), and QWEN_COLAB_CONTEXT_WINDOW won only as a positive whole number; SUMMARIZE_CALL_TOKENS followed it`);
});