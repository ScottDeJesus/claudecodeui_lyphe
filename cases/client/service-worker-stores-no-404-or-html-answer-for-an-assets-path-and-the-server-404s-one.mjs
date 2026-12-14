// protects: public/sw.js, server/index.ts
// writes: none
//
// An empty Cache Storage and a server that answers a missing /assets/ chunk with 404, or with 200 text/html (the app's
// page, as vite preview on :5184 does) → public/sw.js handles fetches for those chunks and for a real 200 JavaScript
// chunk → neither the 404 nor the HTML answer is stored in any cache, the JavaScript chunk still reaches the page, and
// server/index.ts's catch-all still answers a path with a file extension 404 before it would send the app's page

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { ORIGIN, loadServiceWorker } from "../lib/sw_rig.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const SW = path.join(REPO, "public/sw.js");
const SERVER = path.join(REPO, "server/index.ts");
const PAGE = '<!doctype html><html><head><title>CloudCLI</title></head><body><div id="root"></div></body></html>';
const GONE_404 = "/assets/gone-404-a1b2c3.js";
const GONE_PAGE = "/assets/gone-page-d4e5f6.js";
const LIVE = "/assets/live-ok-0a9b8c.js";
const LIVE_BODY = "export const ok = 1;";

const answer = (body, type, status = 200) => new Response(body, { status, headers: { "content-type": type } });

function routes(u) {
  const p = u.pathname;
  if (p === "/manifest.json") return answer("{}", "application/manifest+json");
  if (p === "/" || p === "/index.html") return answer(PAGE, "text/html");
  if (p === GONE_404) return answer("Not found", "text/html; charset=utf-8", 404);
  if (p === GONE_PAGE) return answer(PAGE, "text/html; charset=utf-8");
  if (p === LIVE) return answer(LIVE_BODY, "text/javascript");
  return null;
}

/** server/index.ts: the app.get('*') catch-all refuses a path with an extension (404) before it sends index.html. */
function serverFault(src) {
  const at = src.search(/app\.get\(\s*['"]\*['"]/);
  if (at < 0) return "server/index.ts: no app.get('*') catch-all found";
  const body = src.slice(at);
  const send = body.search(/sendFile\(\s*indexPath/);
  const guard = body.search(/extname\(\s*req\.path\s*\)[\s\S]{0,160}?status\(\s*404\s*\)/);
  if (guard < 0 || (send >= 0 && guard > send)) return "server/index.ts: the catch-all no longer answers a path with a file extension 404 before sending the app's page";
  return null;
}

runCase(async () => {
  let source, server;
  try { source = fs.readFileSync(SW, "utf8"); server = fs.readFileSync(SERVER, "utf8"); } catch (e) { return cannotRun("unreadable: " + e.message); }
  const faults = [];
  const fromServer = serverFault(server);
  if (fromServer) faults.push(fromServer);

  let sw;
  try { sw = loadServiceWorker(source, routes); } catch (e) { return broken("public/sw.js does not load in a service-worker scope: " + e.message + (fromServer ? " · " + fromServer : "")); }
  try {
    await sw.dispatch("install");
    await sw.dispatch("activate");
    for (const p of [GONE_404, GONE_PAGE, LIVE]) {
      const res = await sw.dispatch("fetch", { request: new Request(ORIGIN + p), clientId: "" });
      if (p === LIVE) {
        const text = res ? await res.text() : "";
        if (!res || res.status !== 200 || text !== LIVE_BODY) faults.push("public/sw.js: the live JavaScript chunk did not reach the page (status " + (res?.status ?? "none") + ")");
      }
    }
  } catch (e) {
    faults.push("public/sw.js threw handling the fetches: " + e.message);
  }
  const stored = [];
  for (const [name, entries] of sw.caches.store) for (const u of entries.keys()) if (u.includes("/assets/gone-")) stored.push(name + " " + new URL(u).pathname + " (" + entries.get(u).status + " " + entries.get(u).headers.get("content-type") + ")");
  if (stored.length) faults.push("public/sw.js stored " + stored.length + " answer(s) that are not a good asset — " + stored.join(", "));
  if (faults.length) return broken(faults.join(" · "));
  return held("public/sw.js stored neither the 404 nor the 200 text/html answer for a missing chunk and passed the live chunk through; server/index.ts's catch-all 404s a path with an extension");
});
