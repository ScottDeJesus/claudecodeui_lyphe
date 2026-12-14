// protects: server/modules/websocket/services/plugin-websocket-proxy.service.ts
// writes: none
//
// The proxy holds a client's frames while the plugin's upstream is CONNECTING, capped (256 frames / 1 MiB) so a flood cannot
// grow server memory without bound; past the cap the client is closed 4413. The cap must be hard: a frame that arrives past
// it is neither held nor, once the upstream opens, forwarded to the plugin, and the overflow is logged once, not per frame.
// A client that ignores the close frame keeps the socket CLOSING for ws's close timeout, so this case speaks raw websocket
// over TCP and never answers the close. Real sockets on 127.0.0.1: a plugin whose handshake answers 300 ms late, the real
// handlePluginWsProxy in front. Every socket and server it starts is closed when the case ends.

import crypto from "node:crypto";
import http from "node:http";
import net from "node:net";
import { WebSocketServer } from "ws";

import { broken, held, runCase } from "../lib/case.mjs";
import { handlePluginWsProxy } from "../../server/modules/websocket/services/plugin-websocket-proxy.service.ts";

const PLACE = "server/modules/websocket/services/plugin-websocket-proxy.service.ts";
const HANDSHAKE_DELAY_MS = 300;
const CAP_FRAMES = 256;
const SENT = 2000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const listen = (server: http.Server) =>
  new Promise<number>((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as any).port)));

function maskedText(text: string): Buffer {
  const payload = Buffer.from(text);
  const mask = crypto.randomBytes(4);
  const body = Buffer.alloc(payload.length);
  for (let i = 0; i < payload.length; i += 1) body[i] = payload[i] ^ mask[i % 4];
  return Buffer.concat([Buffer.from([0x81, 0x80 | payload.length]), mask, body]);
}

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const realWarn = console.warn;
  const realLog = console.log;
  let warns = 0;
  console.warn = () => { warns += 1; };
  console.log = () => {};
  t.defer(() => { console.warn = realWarn; console.log = realLog; });

  const pluginServer = http.createServer();
  const pluginWss = new WebSocketServer({ noServer: true });
  const got: string[] = [];
  pluginServer.on("upgrade", (req, socket, head) => {
    setTimeout(() => {
      if (socket.destroyed) return;
      pluginWss.handleUpgrade(req, socket, head, (ws) => ws.on("message", (data) => got.push(String(data))));
    }, HANDSHAKE_DELAY_MS);
  });
  const pluginPort = await listen(pluginServer);
  t.defer(() => { for (const ws of pluginWss.clients) ws.terminate(); pluginWss.close(); pluginServer.close(); });

  const frontServer = http.createServer();
  const frontWss = new WebSocketServer({ server: frontServer });
  frontWss.on("connection", (ws) => handlePluginWsProxy(ws as any, "/plugin-ws/caseplugin", () => pluginPort));
  const frontPort = await listen(frontServer);
  t.defer(() => { for (const ws of frontWss.clients) ws.terminate(); frontWss.close(); frontServer.close(); });

  let fromServer = Buffer.alloc(0);
  const socket = net.connect(frontPort, "127.0.0.1");
  t.defer(() => socket.destroy());
  socket.on("error", () => {});
  const upgraded = await new Promise<boolean>((resolve) => {
    socket.on("connect", () => {
      socket.write(
        `GET /plugin-ws/caseplugin HTTP/1.1\r\nHost: 127.0.0.1:${frontPort}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
          `Sec-WebSocket-Key: ${crypto.randomBytes(16).toString("base64")}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
      );
    });
    let head = Buffer.alloc(0);
    let done = false;
    socket.on("data", (chunk: Buffer) => {
      if (done) { fromServer = Buffer.concat([fromServer, chunk]); return; }
      head = Buffer.concat([head, chunk]);
      const end = head.indexOf("\r\n\r\n");
      if (end < 0) return;
      done = true;
      fromServer = head.subarray(end + 4);
      resolve(head.subarray(0, 12).toString() === "HTTP/1.1 101");
    });
    setTimeout(() => resolve(false), 3000);
  });
  if (!upgraded) return broken(`${PLACE}: the raw client was not upgraded by the proxy front`);

  const frames: Buffer[] = [];
  for (let i = 0; i < SENT; i += 1) frames.push(maskedText(`f${i}`));
  socket.write(Buffer.concat(frames));
  await sleep(HANDSHAKE_DELAY_MS + 1000);

  const at = fromServer.indexOf(0x88);
  const closeCode = at >= 0 && fromServer.length >= at + 4 ? fromServer.readUInt16BE(at + 2) : null;
  const wrong: string[] = [];
  if (closeCode !== 4413) wrong.push(`the client was sent close ${closeCode ?? "none"}, not 4413`);
  if (got.length > CAP_FRAMES) wrong.push(`the plugin received ${got.length} of ${SENT} frames, past the ${CAP_FRAMES}-frame cap — frames past the cap were held and flushed on the upstream's open`);
  if (warns > 1) wrong.push(`the overflow was logged ${warns} times, once per frame past the cap`);
  if (wrong.length > 0) return broken(`${PLACE}: ${wrong.join("; ")}`);
  return held(`close 4413 sent; the plugin received ${got.length} frames (cap ${CAP_FRAMES}); overflow logged ${warns} time(s)`);
});
