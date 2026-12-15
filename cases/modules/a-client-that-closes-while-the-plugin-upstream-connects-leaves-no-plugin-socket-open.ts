// protects: server/modules/websocket/services/plugin-websocket-proxy.service.ts
// writes: none
//
// A client that goes away while the proxy's upstream is still CONNECTING must take the upstream with it: closed or
// terminated in any state but CLOSED. Before the fix both client handlers closed the upstream only when it was OPEN, so the
// upstream finished its handshake afterwards and stayed connected to the plugin with nobody behind it. Real ws sockets on
// 127.0.0.1: a plugin whose handshake answers 500 ms late, the real handlePluginWsProxy in front, a client that closes the
// moment it opens; 1.5 s later the plugin must hold no open socket. Every server it starts is closed when the case ends.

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
  const opened = await new Promise<boolean>((resolve) => {
    client.on("open", () => { client.close(1000, "case leaves during connect"); resolve(true); });
    setTimeout(() => resolve(false), 3000);
  });
  if (!opened) return broken(`${PLACE}: the client socket never opened through the proxy front`);
  await sleep(1500);
  const open = [...plugin.wss.clients].filter((ws) => ws.readyState === WebSocket.OPEN).length;
  if (open > 0) {
    return broken(`${PLACE}: the plugin still holds ${open} open socket(s) 1.5 s after the client closed during connect (${plugin.connections()} handshake(s) completed) — the upstream was not closed or terminated while CONNECTING`);
  }
  return held(`the plugin holds no open socket 1.5 s after the client closed during connect (${plugin.connections()} handshake(s) completed)`);
});
