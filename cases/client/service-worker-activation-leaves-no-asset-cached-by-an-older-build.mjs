// protects: public/sw.js
// writes: none
//
// Cache Storage holding hashed /assets/ chunks from an older build (in the cache named claude-ui-v2 and in another
// older cache) → public/sw.js installs and activates in a simulated service-worker scope → no cache still holds any of
// those older-build /assets/ entries, so a browser's cached assets belong to the build it now serves

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { ORIGIN, loadServiceWorker } from "../lib/sw_rig.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const SW = path.join(REPO, "public/sw.js");
const OLD = ["/assets/index-OLDBUILD1.js", "/assets/chunk-OLDBUILD2.js", "/assets/style-OLDBUILD3.css"];
const INDEX = '<!doctype html><html><head><script type="module" src="/assets/index-NEWBUILD.js"></script>'
  + '<link rel="stylesheet" href="/assets/style-NEWBUILD.css"></head><body><div id="root"></div></body></html>';

const answer = (body, type, status = 200) => new Response(body, { status, headers: { "content-type": type } });

function routes(u) {
  const p = u.pathname;
  if (p === "/" || p === "/index.html") return answer(INDEX, "text/html");
  if (p === "/manifest.json") return answer("{}", "application/manifest+json");
  if (p.endsWith("NEWBUILD.js")) return answer("export {}", "text/javascript");
  if (p.endsWith("NEWBUILD.css")) return answer("a{}", "text/css");
  return null;
}

runCase(async () => {
  let source;
  try { source = fs.readFileSync(SW, "utf8"); } catch (e) { return cannotRun("public/sw.js unreadable: " + e.message); }
  let sw;
  try { sw = loadServiceWorker(source, routes); } catch (e) { return broken("public/sw.js does not load in a service-worker scope: " + e.message); }
  const { store } = sw.caches;
  store.set("claude-ui-v2", new Map([
    [ORIGIN + OLD[0], answer("old", "text/javascript")],
    [ORIGIN + OLD[1], answer("old", "text/javascript")],
    [ORIGIN + "/manifest.json", answer("{}", "application/manifest+json")],
  ]));
  store.set("claude-ui-build-older", new Map([[ORIGIN + OLD[2], answer("old", "text/css")]]));
  try {
    await sw.dispatch("install");
    await sw.dispatch("activate");
  } catch (e) {
    return broken("public/sw.js threw during install or activate: " + e.message);
  }
  const left = [];
  for (const [name, entries] of store) for (const u of entries.keys()) if (u.includes("OLDBUILD")) left.push(name + " " + new URL(u).pathname);
  if (left.length) return broken("public/sw.js: after install and activate " + left.length + " of " + OLD.length + " older-build assets are still cached — " + left.join(", "));
  return held("public/sw.js: install and activate left none of " + OLD.length + " older-build assets cached (caches now: " + ([...store.keys()].join(", ") || "none") + ")");
});
