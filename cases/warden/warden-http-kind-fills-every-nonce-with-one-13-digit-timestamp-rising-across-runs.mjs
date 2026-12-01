// protects: warden/src/probe-kinds/http.mjs, cases/warden/warden-http-kind-fills-every-nonce-with-one-fresh-alphanumeric-token-per-run.mjs
// writes: none
//
// Three runs of the warden's http kind started at once against a throwaway listener, url /src/main.tsx?t={nonce}&again={nonce}
// -> each run fills both places with one 13-digit millisecond timestamp within a day of now, and the three runs send three
// different values (a monotonic stamp, never the same twice in one millisecond). Vite's dev server strips exactly that shape
// (removeTimestampQuery, /(\?|&)t=\d{13}(?:&|$)/), so the canary never becomes a module of its own that lives as long as the
// server. The suite's older nonce case, while its file is there, pins the same 13 digits, not a letters-and-digits token.

import fs from "node:fs";

import { broken, held, runCase } from "../lib/case.mjs";
import { startListener } from "../lib/http_listener.mjs";

const HERE = import.meta.url;
const KIND = "warden/src/probe-kinds/http.mjs";
const KIND_FILE = new URL("../../" + KIND, HERE);
const OLD_PIN = "cases/warden/warden-http-kind-fills-every-nonce-with-one-fresh-alphanumeric-token-per-run.mjs";
const OLD_PIN_FILE = new URL("../../" + OLD_PIN, HERE);
const FILLED = /^\/src\/main\.tsx\?t=([^&]*)&again=([^&]*)$/;
const VITE_STRIPS = /(\?|&)t=\d{13}(?:&|$)/;
const DAY_MS = 86400000;
const RUNS = 3;

runCase(async () => {
  const wrong = new Set();
  const tokens = [];
  const badShape = [];
  const { run } = await import(KIND_FILE.href);
  const listener = await startListener("ok");
  try {
    const spec = { key: "case/nonce-stamp", kind: "http", url: listener.origin + "/src/main.tsx?t={nonce}&again={nonce}", timeout: 5 };
    const before = Date.now();
    const results = await Promise.all(Array.from({ length: RUNS }, () => run(spec, {})));
    if (listener.targets.length !== RUNS) wrong.add(KIND + ": " + RUNS + " runs reached the listener " + listener.targets.length + " times");
    for (const target of listener.targets) {
      const match = target.match(FILLED);
      if (!match) { wrong.add(KIND + ": a run sent " + target + ", not one token in t= and again="); continue; }
      tokens.push(match[1]);
      if (match[1] !== match[2]) wrong.add(KIND + ": one run filled its two {nonce} differently: " + target);
      if (!/^\d{13}$/.test(match[1]) || !VITE_STRIPS.test(target)) badShape.push(match[1]);
      else if (Math.abs(Number(match[1]) - before) > DAY_MS) wrong.add(KIND + ": t=" + match[1] + " is not a timestamp of now (" + before + ")");
    }
    if (badShape.length) wrong.add(KIND + ": runs send t=" + badShape.join(", ") + ", not the 13-digit timestamp Vite strips, so each canary is a module of its own");
    if (tokens.length === RUNS && new Set(tokens).size !== RUNS) wrong.add(KIND + ": three runs started at once sent " + tokens.join(", ") + ": a value repeated");
    const notOk = results.find((result) => result.status !== "ok");
    if (notOk) wrong.add(KIND + ": a run answered 200 ended " + notOk.status + " (" + notOk.value + ")");
  } finally {
    await listener.close();
  }
  if (fs.existsSync(OLD_PIN_FILE) && !/\\d\{13\}/.test(fs.readFileSync(OLD_PIN_FILE, "utf8"))) {
    wrong.add(OLD_PIN + " still pins a letters-and-digits token, not the 13 digits");
  }
  if (wrong.size) return broken([...wrong].join("; "));
  return held("three runs started at once sent t=" + tokens.join(", ") + ": 13 digits each, the same in both places, all different, and no case pins the old token");
});
