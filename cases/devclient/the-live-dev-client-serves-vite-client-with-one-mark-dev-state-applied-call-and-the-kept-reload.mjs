// protects: vite-plugins/keepPageOnReconnect.js, vite.config.js, package.json, package-lock.json
// writes: none
//
// cloudcli-client-dev.service running on :5183 → GET http://127.0.0.1:5183/@vite/client → 200, and the client it
// serves carries exactly one __markDevStateApplied(); call and exactly one await __keepPageOrReload(); in place
// of Vite's reload after the ping, so a tab that reconnects to an unchanged server keeps its page and every HMR
// update refreshes the state it compares

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const URL_CLIENT = "http://127.0.0.1:5183/@vite/client";
const MARK = "__markDevStateApplied();";
const KEPT = "await __keepPageOrReload();";
const count = (text, word) => text.split(word).length - 1;

runCase(async () => {
  let res;
  try { res = await fetch(URL_CLIENT, { signal: AbortSignal.timeout(30000) }); }
  catch (error) { return cannotRun("the dev client on :5183 did not answer: " + String(error && error.message || error).slice(0, 120)); }
  if (res.status !== 200) return broken(URL_CLIENT + " answered " + res.status);
  const text = await res.text();
  if (count(text, MARK) !== 1) return broken("the served Vite client carries " + count(text, MARK) + " " + MARK);
  if (count(text, KEPT) !== 1) return broken("the served Vite client carries " + count(text, KEPT) + " " + KEPT);
  return held("the served Vite client (" + text.length + " chars) carries 1 " + MARK + " and 1 " + KEPT);
});
