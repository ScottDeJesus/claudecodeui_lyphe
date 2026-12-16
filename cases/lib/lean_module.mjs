// lean_module.mjs — the lean-context module (server/modules/lean-context/) over a scratch database and a stand-in service, for cases/leanmodule/.
//
//   import { LINES, standIn, leanGround, until, settle } from "../lib/lean_module.mjs";
//   const service = await standIn(t);                    // a loopback http server: GET /health, GET /c/<id>/stats, DELETE /c/<id>
//                                                        // service.seen = ["METHOD url", ...]; service.mode = { hang, deleteStatus (a number, or a function of the chat id), upstreams, stats }
//                                                        // service.stop() / service.start() close and reopen the SAME port
//   const ground = await leanGround(t, "label", { service, beforeCreate, defaultAddr });
//                                                        // ground.missing says why the barrel cannot be used; else
//                                                        // { hooks, lean, database, folder, newChat(lean, drop), door(route, {auth}), port }
//
// NOTHING REAL IS OPENED. DATABASE_PATH names a scratch file before any database module loads; LEAN_CONTEXT_ADDR names the
// stand-in (or is removed, for the default-address case); the module's route is served on a loopback express app and is
// signed in with a JWT made from the scratch database's own secret. The module is built exactly as server/index.ts builds it:
// createLeanContextModule(app). No model is called and the real service on :18470 is never asked.

import { writeFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";

import jwt from "jsonwebtoken";

import { contextOf } from "./code_mode_chat.mjs";
import { addUser } from "./gemini_meter.mjs";
import { scratchDir } from "./scratch.mjs";

const SERVER = "../../server/modules";
const firstLine = (error) => String(error?.message ?? error).split("\n")[0];

/** The four lines, as the design writes them (UPSTREAM carries `<origin>`). */
export const LINES = {
  DOWN: 'Lean context is on for this chat, but its service is not running. Start it with "systemctl --user start cloudcli-lean", or turn Lean off for this chat.',
  UPSTREAM: "Lean context's service does not accept this chat's API endpoint (<origin>). Add it to LEAN_CONTEXT_UPSTREAMS for cloudcli-lean, or turn Lean off for this chat.",
  REMOTE: "Lean context works only for chats that run on this machine. Turn Lean off for this chat.",
  MODEL: "Lean context works on Opus and Fable chats only.",
};

/** Polls `check` (a state the module reaches by itself) up to `ms`; true when it came true. */
export async function until(check, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return true;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  return Boolean(await check());
}

/** A short look at a moment where NOTHING is supposed to happen. */
export const settle = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The service's stand-in on a loopback port the system picks. */
export async function standIn(t) {
  const seen = [];
  const mode = { hang: false, deleteStatus: 200, upstreams: ["https://api.anthropic.com"], stats: { keys: 7, freed_chars: 1500, freed_tokens: 500 } };
  const sockets = new Set();
  const answer = (res, status, body) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const server = http.createServer((req, res) => {
    seen.push(`${req.method} ${req.url}`);
    if (mode.hang) return;
    if (req.method === "GET" && req.url === "/health") return answer(res, 200, { service: "lean-context", version: "0.0.0", upstreams: mode.upstreams });
    if (req.method === "GET" && /^\/c\/[^/]+\/stats$/.test(req.url)) return answer(res, 200, mode.stats);
    if (req.method === "DELETE" && /^\/c\/[^/]+$/.test(req.url)) return answer(res, typeof mode.deleteStatus === "function" ? mode.deleteStatus(req.url.slice(3)) : mode.deleteStatus, { deleted: true });
    return answer(res, 404, { error: "no such route" });
  });
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });
  const listen = (port) =>
    new Promise((resolve, reject) => {
      const failed = (error) => reject(error);
      server.once("error", failed);
      server.listen(port, "127.0.0.1", () => {
        server.off("error", failed);
        resolve(server.address().port);
      });
    });
  const port = await listen(0);
  const stop = () =>
    new Promise((resolve) => {
      for (const socket of sockets) socket.destroy();
      server.close(() => resolve());
    });
  t.defer(stop);
  return { port, addr: `127.0.0.1:${port}`, seen, mode, stop, start: () => listen(port) };
}

/** The scratch ground: database, module built on a loopback express app, the runtime context's lean hooks, a signed-in door. */
export async function leanGround(t, label, { service, beforeCreate, defaultAddr = false } = {}) {
  const folder = await scratchDir(t, label);
  process.env.DATABASE_PATH = path.join(folder, "auth.db");
  await writeFile(process.env.DATABASE_PATH, "");
  if (defaultAddr) delete process.env.LEAN_CONTEXT_ADDR;
  else process.env.LEAN_CONTEXT_ADDR = service.addr;
  const database = await import(`${SERVER}/database/index.ts`);
  await database.initializeDatabase();
  if (beforeCreate) await beforeCreate(database);

  let lean;
  try {
    lean = await import(`${SERVER}/lean-context/index.ts`);
  } catch (error) {
    return { missing: `the lean-context barrel will not load: ${firstLine(error)}` };
  }
  if (typeof lean.createLeanContextModule !== "function") return { missing: "the lean-context barrel exports no createLeanContextModule" };

  const { default: express } = await import("express");
  const app = express();
  await lean.createLeanContextModule(app);
  const server = http.createServer(app);
  const port = await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
  t.defer(() => {
    server.closeAllConnections?.();
    server.close();
  });

  const hooks = (await contextOf()).context?.lean;
  const userId = addUser(database.getConnection(), "lean-case");
  const secret = process.env.JWT_SECRET || database.appConfigDb.getOrCreateJwtSecret();
  const token = jwt.sign({ userId, username: "lean-case" }, secret);

  const door = async (route, { auth = true } = {}) => {
    const res = await fetch(`http://127.0.0.1:${port}${route}`, { headers: auth ? { authorization: `Bearer ${token}` } : {} });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, json, text };
  };

  const newChat = (leanWord = null, drop = null) => {
    const id = crypto.randomUUID();
    database.sessionsDb.createAppSession(id, "claude", folder, "lean module case");
    if (leanWord !== null) database.sessionsDb.setSessionLean(id, Boolean(leanWord), Boolean(drop));
    return id;
  };

  return { hooks, lean, database, folder, newChat, door, port };
}