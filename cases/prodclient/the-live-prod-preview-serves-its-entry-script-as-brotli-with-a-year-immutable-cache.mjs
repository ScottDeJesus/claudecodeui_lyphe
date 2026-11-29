// protects: vite-plugins/precompressedAssets.js, vite-plugins/compressResponses.js, vite.config.js, scripts/prod-client-build.sh, package.json
// writes: none
//
// cloudcli-client-prod.service serving .prod-client/current on :5184 → the hashed module entry script named in
// the live index.html is requested with Accept-Encoding: br → 200 with Content-Encoding: br and Cache-Control:
// public, max-age=31536000, immutable

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const PAGE = path.join(REPO, ".prod-client/current/index.html");
const IMMUTABLE = "public, max-age=31536000, immutable";

const head = (url) => new Promise((resolve, reject) => {
  const req = http.get(url, { headers: { "Accept-Encoding": "br" }, timeout: 20000 }, (res) => { res.resume(); resolve(res); });
  req.on("timeout", () => req.destroy(new Error("timed out")));
  req.on("error", reject);
});

runCase(async () => {
  if (!fs.existsSync(PAGE)) return cannotRun(".prod-client/current/index.html does not exist: no production build is live");
  const entry = /<script type="module"[^>]*\bsrc="(\/assets\/[^"]+\.js)"/.exec(fs.readFileSync(PAGE, "utf8"));
  if (!entry) return broken("the live index.html names no /assets/*.js module entry");
  let res;
  try { res = await head("http://127.0.0.1:5184" + entry[1]); }
  catch (error) { return cannotRun(":5184 did not answer: " + String(error && error.message || error).slice(0, 120)); }
  const enc = res.headers["content-encoding"], cache = res.headers["cache-control"];
  if (res.statusCode !== 200) return broken(entry[1] + " answered " + res.statusCode);
  if (enc !== "br") return broken(entry[1] + " answered Content-Encoding " + JSON.stringify(enc));
  if (cache !== IMMUTABLE) return broken(entry[1] + " answered Cache-Control " + JSON.stringify(cache));
  return held(entry[1] + " answered 200, Content-Encoding br, Cache-Control " + cache);
});
