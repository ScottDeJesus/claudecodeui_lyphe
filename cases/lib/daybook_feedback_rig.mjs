// daybook_feedback_rig.mjs — what the daybook-feedback lane's behavior cases share: a stand-in Daybook (its internal surface,
// /api/internal/feedback) on a loopback port that records every request it gets, a scratch env file holding a secret, and
// CloudCLI's module built over them and mounted on an express app the way server/index.ts mounts it, the operator signed in as
// 'op-case'. Nothing leaves the machine and nothing outside the scratch folder is written.
//
// CASE_DAYBOOK_MODULE (an absolute path to an index.ts) points the rig at another copy of the module: how a mutated copy is judged.
// Usage: const rig = await laneRig(t, { notes, failOutcomeOnce }); if (!rig) return broken("...not there"); rig.call(method, path, body) -> {status, text, json}
import express from "express";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

export const SECRET = "case-secret-0123456789";
export const OPERATOR = "op-case";
const PREFIX = "/api/internal/feedback";

export async function laneRig(t, { notes = [], failOutcomeOnce = [] } = {}) {
  const prefix = path.join(os.tmpdir(), "case-daybook-lane-");
  const dir = fs.mkdtempSync(prefix);
  t.defer(() => { if (dir.startsWith(prefix)) fs.rmSync(dir, { recursive: true, force: true }); });
  fs.writeFileSync(path.join(dir, ".internal.env"), "EIS_INTERNAL_SECRET=" + SECRET + "\n");
  fs.mkdirSync(path.join(dir, "folder"));
  const store = new Map(notes.map((n) => [String(n.id), { ...n }]));
  const failing = new Set(failOutcomeOnce.map(String));
  const log = [];
  const feeds = { open: 0 };
  const upstream = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      let body = null; try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
      const sub = url.pathname.startsWith(PREFIX) ? url.pathname.slice(PREFIX.length) : url.pathname;
      log.push({ method: req.method, path: sub || "/", query: Object.fromEntries(url.searchParams), headers: req.headers, body });
      const send = (status, obj) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
      if (!url.pathname.startsWith(PREFIX)) return send(404, { error: "outside" });
      if (req.method === "GET" && sub === "/notes") return send(200, { notes: [...store.values()], waiting: [...store.values()].filter((n) => !n.outcome).length });
      if (req.method === "GET" && sub === "/feed") {
        res.writeHead(200, { "content-type": "text/event-stream" }); res.write(": connected\n\n"); feeds.open += 1;
        res.on("close", () => { feeds.open -= 1; });
        return;
      }
      const one = sub.match(/^\/notes\/(\d+)$/);
      if (req.method === "GET" && one) { const n = store.get(one[1]); return n ? send(200, n) : send(404, { error: "no such note" }); }
      const out = sub.match(/^\/notes\/(\d+)\/outcome$/);
      if (req.method === "POST" && out) {
        const n = store.get(out[1]);
        if (!n) return send(404, { error: "no such note" });
        if (failing.delete(out[1])) return send(500, { error: "store down" });
        if (n.outcome) return send(409, { error: "decided", outcome: n.outcome });
        n.outcome = { act: body.act, ref: body.ref, title: body.title, note: body.note, by: "cerberus", at: "2026-12-18T00:00:00Z" };
        return send(201, n.outcome);
      }
      return send(404, { error: "no such route" });
    });
  });
  await new Promise((r) => upstream.listen(0, "127.0.0.1", r));
  t.defer(() => upstream.close());
  process.env.DAYBOOK_URL = "http://127.0.0.1:" + upstream.address().port;
  process.env.DAYBOOK_ENV_FILE = path.join(dir, ".internal.env");
  process.env.DAYBOOK_FOLDER = path.join(dir, "folder");
  process.env.DATABASE_PATH = path.join(dir, "auth.db");
  let mod;
  try { mod = await import(process.env.CASE_DAYBOOK_MODULE ? "file://" + process.env.CASE_DAYBOOK_MODULE : "../../server/modules/daybook-feedback/index.ts"); }
  catch (error) { if (error?.code === "ERR_MODULE_NOT_FOUND" || /Cannot find module/.test(String(error?.message))) return null; throw error; }
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.user = { username: OPERATOR }; next(); });
  app.use("/api/daybook-feedback", mod.createDaybookFeedbackModule().router);
  const server = await new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  t.defer(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port + "/api/daybook-feedback";
  const call = async (method, p, body) => {
    const r = await fetch(base + p, { method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
    return { status: r.status, text, json };
  };
  return { base, call, log, feeds, store };
}
