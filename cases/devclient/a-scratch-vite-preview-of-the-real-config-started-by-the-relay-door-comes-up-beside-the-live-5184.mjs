// protects: package.json, package-lock.json, vite.config.js, /opt/eis-app/cases/lib/relay_door.mjs
// writes: none
//
// The live :5184 preview (cloudcli-client-prod.service) running → the eis-app relay door's startPreview starts a
// scratch `vite preview` of the repo's real config on a port of its own, as the three relay cases do → it answers
// 200, so the cases that judge the X-Gemini-Budget-Plan relay through vite preview run beside the live client.
// Vite 8 refuses a second preview of the same root, config file and mode ("Found another Vite preview process for
// this project … Pass --bypass-lock to bypass this check") unless its launcher passes past that lock.

import http from "node:http";

import { broken, held, runCase } from "../lib/case.mjs";

const DOOR = "/opt/eis-app/cases/lib/relay_door.mjs";

runCase(async () => {
  const live = await fetch("http://127.0.0.1:5184/", { signal: AbortSignal.timeout(5000) }).then((r) => r.status).catch(() => 0);
  if (live !== 200) throw new Error("the live :5184 preview is not answering (" + live + "): there is nothing to stand beside");
  const defers = [];
  const t = { defer: (fn) => defers.push(fn) };
  const api = http.createServer((req, res) => res.writeHead(200, { "content-type": "application/json" }).end("{}"));
  await new Promise((ok, no) => { api.once("error", no); api.listen(0, "127.0.0.1", ok); });
  try {
    const { startPreview } = await import(DOOR);
    let preview;
    try {
      preview = await startPreview(t, api.address().port);
    } catch (e) {
      const said = String((e && e.message) || e).replace(/\s+/g, " ");
      if (/another Vite preview|command-lock|bypass-lock/i.test(said)) return broken("the relay door's vite preview was refused beside :5184: " + said.slice(0, 220));
      throw e;
    }
    const status = await fetch("http://127.0.0.1:" + preview.port + "/", { signal: AbortSignal.timeout(10000) }).then((r) => r.status).catch((e) => "no answer (" + e.message + ")");
    if (status !== 200) return broken("the relay door's vite preview on :" + preview.port + " answered " + status);
    return held("the relay door's vite preview of the real config answered 200 on :" + preview.port + " beside the live :5184");
  } finally {
    for (const fn of defers.reverse()) await Promise.resolve().then(fn).catch(() => {});
    api.close();
  }
});
