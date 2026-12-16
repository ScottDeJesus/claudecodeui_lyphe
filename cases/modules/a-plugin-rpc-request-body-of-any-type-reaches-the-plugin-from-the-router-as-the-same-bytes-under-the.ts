// protects: server/modules/plugins/plugins.routes.ts, cases/lib/plugin_rpc_rig.ts
// writes: none
//
// The plugin rpc proxy must hand the plugin the request the client sent. Here the real createPluginsRouter is mounted alone on an
// express app (no body parser ahead of it) in front of a stand-in plugin that echoes the bytes and content-type it received; a client
// POSTs json, a urlencoded form, text/plain, octet-stream, a multipart upload and a chunked json body, each as exact bytes. Every
// body must reach the plugin byte for byte under its own content-type. Every server it starts is closed when the case ends.

import express from "express";

import { broken, held, runCase } from "../lib/case.mjs";
import { echoPlugin, judgeBodies, type Defer } from "../lib/plugin_rpc_rig.ts";
import { createPluginsRouter } from "../../server/modules/plugins/plugins.routes.ts";

const PLACE = "server/modules/plugins/plugins.routes.ts";

runCase(async (t: Defer) => {
  const pluginPort = await echoPlugin(t);
  const app = express();
  app.use("/api/plugins", createPluginsRouter({ prepareRpc: async () => ({ port: pluginPort, secrets: {} }) } as any));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.defer(() => server.close());
  const bad = await judgeBodies((server.address() as any).port, "/api/plugins/caseplugin/rpc/echo", {});
  if (bad.length) return broken(`${PLACE}: ${bad.join(" | ")}`);
  return held("all six bodies — json, form, text, octet-stream, multipart, chunked json — reached the plugin byte for byte under their own content-types");
});
