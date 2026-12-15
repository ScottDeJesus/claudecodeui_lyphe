// protects: vite-plugins/precompressedAssets.js
// writes: none
//
// The live production preview on :5184 serving .prod-client/current → a GET or HEAD for a hashed /assets/ chunk that
// is not in the served build (with and without Accept-Encoding br) → 404 with no immutable cache, while the entry chunk
// the live index.html names still answers 200 JavaScript and a client route with no extension asked for text/html
// still answers 200 text/html

import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const PAGE = path.join(REPO, ".prod-client/current/index.html");
const ORIGIN = "http://127.0.0.1:5184";
const PLACE = "vite-plugins/precompressedAssets.js";

const ask = (method, p, headers) => new Promise((resolve, reject) => {
  const req = http.request(ORIGIN + p, { method, headers, timeout: 20000 }, (res) => {
    res.resume();
    res.on("end", () => resolve(res));
  });
  req.on("timeout", () => req.destroy(new Error("timed out")));
  req.on("error", reject);
  req.end();
});

runCase(async () => {
  if (!fs.existsSync(PAGE)) return cannotRun(".prod-client/current/index.html does not exist: no production build is live");
  const entry = /<script type="module"[^>]*\bsrc="(\/assets\/[^"]+\.js)"/.exec(fs.readFileSync(PAGE, "utf8"));
  if (!entry) return broken("the live index.html names no /assets/*.js module entry");
  const tag = crypto.randomBytes(6).toString("hex");
  const missJs = `/assets/no-such-chunk-${tag}.js`;
  const missCss = `/assets/no-such-style-${tag}.css`;
  const misses = [
    ["GET", missJs, { Accept: "*/*", "Accept-Encoding": "br" }, "GET br"],
    ["GET", missJs, { Accept: "*/*" }, "GET plain"],
    ["HEAD", missJs, { Accept: "*/*", "Accept-Encoding": "br" }, "HEAD br"],
    ["GET", missCss, { Accept: "text/css,*/*", "Accept-Encoding": "br" }, "GET css"],
  ];
  const faults = [];
  const seen = [];
  try {
    for (const [method, p, headers, label] of misses) {
      const res = await ask(method, p, headers);
      const type = res.headers["content-type"] || "none";
      const cache = res.headers["cache-control"] || "none";
      seen.push(`${label} ${res.statusCode}`);
      if (res.statusCode !== 404) faults.push(`${PLACE}: missing chunk ${p} (${label}) answered ${res.statusCode} ${type}, not 404`);
      else if (/immutable/.test(cache)) faults.push(`${PLACE}: missing chunk ${p} (${label}) answered 404 with Cache-Control ${cache}`);
    }
    const real = await ask("GET", entry[1], { Accept: "*/*", "Accept-Encoding": "br" });
    if (real.statusCode !== 200 || !/javascript/.test(String(real.headers["content-type"])))
      faults.push(`${PLACE}: the live entry chunk ${entry[1]} answered ${real.statusCode} ${real.headers["content-type"]}`);
    const route = `/session/case-probe-${tag}`;
    const nav = await ask("GET", route, { Accept: "text/html,application/xhtml+xml", "Accept-Encoding": "br" });
    if (nav.statusCode !== 200 || !/text\/html/.test(String(nav.headers["content-type"])))
      faults.push(`${PLACE}: the client route ${route} answered ${nav.statusCode} ${nav.headers["content-type"]}, not the app's page`);
  } catch (error) {
    return cannotRun(":5184 did not answer: " + String((error && error.message) || error).slice(0, 120));
  }
  if (faults.length) return broken(faults.join(" · "));
  return held(`${PLACE}: missing chunk answered 404 (${seen.join(", ")}); ${entry[1]} 200 JavaScript; a client route 200 text/html`);
});
