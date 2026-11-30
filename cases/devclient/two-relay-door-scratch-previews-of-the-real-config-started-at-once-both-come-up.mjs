// protects: vite.config.js, package.json, package-lock.json, deploy/systemd/cloudcli-client-prod.service, /opt/eis-app/cases/lib/relay_door.mjs
// writes: none
//
// The eis-app relay door's startPreview called twice at once, as two relay cases running side by side do → two
// scratch `vite preview` processes of the repo's real config, each on a port of its own → both answer 200.
// Vite 8 refuses a second preview of the same root, config file and mode ("Found another Vite preview process for
// this project … Pass --bypass-lock to bypass this check"). The live :5184 unit takes that lock (it passes no
// --bypass-lock), so each scratch preview the door starts must bypass it, or two of them refuse each other.

import http from "node:http";

import { broken, held, runCase } from "../lib/case.mjs";

const DOOR = "/opt/eis-app/cases/lib/relay_door.mjs";

runCase(async () => {
  const defers = [];
  const t = { defer: (fn) => defers.push(fn) };
  const api = http.createServer((req, res) => res.writeHead(200, { "content-type": "application/json" }).end("{}"));
  await new Promise((ok, no) => { api.once("error", no); api.listen(0, "127.0.0.1", ok); });
  try {
    const { startPreview } = await import(DOOR);
    const both = await Promise.allSettled([startPreview(t, api.address().port), startPreview(t, api.address().port)]);
    const refused = both.filter((r) => r.status === "rejected").map((r) => String((r.reason && r.reason.message) || r.reason).replace(/\s+/g, " "));
    if (refused.some((s) => /another Vite preview|command-lock|bypass-lock/i.test(s))) return broken("one of two relay-door previews started at once was refused by Vite's command lock: " + refused[0].slice(0, 220));
    if (refused.length) throw new Error(refused[0]);
    const codes = [];
    for (const r of both) codes.push(await fetch("http://127.0.0.1:" + r.value.port + "/", { signal: AbortSignal.timeout(10000) }).then((x) => x.status).catch((e) => "no answer (" + e.message + ")"));
    if (codes.some((c) => c !== 200)) return broken("the two relay-door previews answered " + codes.join(" and "));
    return held("two relay-door previews of the real config started at once both answered 200 (:" + both.map((r) => r.value.port).join(", :") + ")");
  } finally {
    for (const fn of defers.reverse()) await Promise.resolve().then(fn).catch(() => {});
    api.close();
  }
});
