// protects: server/modules/websocket/services/plugin-websocket-proxy.service.ts
// writes: none
//
// A plugin frontend may send its hello the instant its own socket opens; the proxy has only just built the upstream to the
// plugin then, so the frame arrives while the upstream is CONNECTING. The proxy must hold such frames and send them, in order,
// when the upstream opens. Real ws sockets on 127.0.0.1: a plugin whose handshake answers 500 ms late, the real
// handlePluginWsProxy in front of it, and a client that sends "hello" and "second" on open and "later" 1.2 s after.
// Every server it starts is closed when the case ends.

import http from "node:http";
import { WebSocket, WebSocketServer } from "ws";

import { broken, held, runCase } from "../lib/case.mjs";
import { handlePluginWsProxy } from "../../server/modules/websocket/services/plugin-websocket-proxy.service.ts";

const PLACE = "server/modules/websocket/services/plugin-websocket-proxy.service.ts";
const HANDSHAKE_DELAY_MS = 500;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const listen = (server: http.Server) =>
  new Promise<number>((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as any).port)));

// A plugin's websocket server whose handshake answers HANDSHAKE_DELAY_MS late, so the proxy's upstream sits in CONNECTING.
async function slowPlugin(t: { defer: (cleanup: () => unknown) => void }) {
  const server = http.createServer();
  const wss = new WebSocketServer({ noServer: true });
  const got: string[] = [];
  let connections = 0;
  server.on("upgrade", (req, socket, head) => {
    setTimeout(() => {
      if (socket.destroyed) return;
      wss.handleUpgrade(req, socket, head, (ws) => {
        connections += 1;
        ws.on("message", (data) => got.push(String(data)));
      });
    }, HANDSHAKE_DELAY_MS);
  });
  const port = await listen(server);
  t.defer(() => { for (const ws of wss.clients) ws.terminate(); wss.close(); server.close(); });
  return { port, got, wss, connections: () => connections };
}

// The proxy's front: each client socket it accepts is handed to handlePluginWsProxy, as the server's upgrade path does.
async function proxyFront(t: { defer: (cleanup: () => unknown) => void }, pluginPort: number) {
  const server = http.createServer();
  const wss = new WebSocketServer({ server });
  wss.on("connection", (ws) => handlePluginWsProxy(ws as any, "/plugin-ws/caseplugin", () => pluginPort));
  const port = await listen(server);
  t.defer(() => { for (const ws of wss.clients) ws.terminate(); wss.close(); server.close(); });
  return port;
}

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const plugin = await slowPlugin(t);
  const front = await proxyFront(t, plugin.port);
  const client = new WebSocket(`ws://127.0.0.1:${front}/plugin-ws/caseplugin`);
  t.defer(() => client.terminate());
  client.on("error", () => {});
  client.on("open", () => { client.send("hello"); client.send("second"); });
  await sleep(1200);
  if (client.readyState === WebSocket.OPEN) client.send("later");
  await sleep(800);
  const want = ["hello", "second", "later"];
  if (JSON.stringify(plugin.got) !== JSON.stringify(want)) {
    return broken(`${PLACE}: the plugin received ${JSON.stringify(plugin.got)}, not ${JSON.stringify(want)} — frames sent while the upstream was CONNECTING were not held and sent in order on its open`);
  }
  return held(`the plugin received ${JSON.stringify(plugin.got)}: both frames sent during the upstream's handshake, then the later one, in order`);
});
