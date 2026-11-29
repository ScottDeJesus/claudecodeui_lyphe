// protects: vite-plugins/keepPageOnReconnect.js, package.json, package-lock.json
// writes: none
//
// vite-plugins/keepPageOnReconnect.js and the Vite client installed at the root → the plugin's transform is run
// over that client with its after-update call made on hmrClient (Vite 7), then on activeHmrClient (Vite 8.4.0),
// then with that call removed, then with the reload after the ping removed → the first two each come back with
// exactly one __markDevStateApplied(); and one await __keepPageOrReload(); and no warning; the third warns
// naming the after-update anchor, the fourth warns naming the reload

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const PLUGIN = path.join(REPO, "vite-plugins/keepPageOnReconnect.js");
const CLIENT = path.join(REPO, "node_modules/vite/dist/client/client.mjs");
const AFTER_UPDATE = /await (\w+)\.notifyListeners\("vite:afterUpdate", payload\);/;
const MARK = "__markDevStateApplied();";
const KEPT = "await __keepPageOrReload();";
const count = (text, word) => text.split(word).length - 1;

runCase(async () => {
  if (!fs.existsSync(CLIENT)) return cannotRun("node_modules/vite/dist/client/client.mjs is not installed");
  const real = fs.readFileSync(CLIENT, "utf8");
  if (!AFTER_UPDATE.test(real)) return broken("the installed Vite client makes no await <client>.notifyListeners(\"vite:afterUpdate\", payload) call for the plugin to follow");
  if (!real.includes("location.reload()")) return broken("the installed Vite client has no location.reload() for the plugin to rewrite");
  const { default: keepPageOnReconnect } = await import(pathToFileURL(PLUGIN).href);
  const hook = keepPageOnReconnect().transform;
  const transform = typeof hook === "function" ? hook : hook && hook.handler;
  if (typeof transform !== "function") return broken("keepPageOnReconnect() has no transform");
  const run = async (code) => {
    const warnings = [];
    const out = await transform.call({ warn: (m) => warnings.push(String((m && m.message) || m)) }, code, CLIENT);
    return { code: typeof out === "string" ? out : (out && out.code) || "", warnings };
  };
  for (const object of ["hmrClient", "activeHmrClient"]) {
    const r = await run(real.replace(AFTER_UPDATE, "await " + object + ".notifyListeners(\"vite:afterUpdate\", payload);"));
    if (count(r.code, MARK) !== 1) return broken("a client calling " + object + ".notifyListeners(\"vite:afterUpdate\", payload) comes back with " + count(r.code, MARK) + " " + MARK);
    if (count(r.code, KEPT) !== 1) return broken("a client calling " + object + " comes back with " + count(r.code, KEPT) + " " + KEPT);
    if (r.warnings.length) return broken("a client calling " + object + " was transformed with the warning " + JSON.stringify(r.warnings[0]));
  }
  const noAfter = await run(real.replace(AFTER_UPDATE, ""));
  if (!noAfter.warnings.some((w) => /after.?update|notifyListeners/i.test(w))) return broken("a client with no after-update call is transformed with " + (noAfter.warnings.length ? "only " + JSON.stringify(noAfter.warnings) : "no warning"));
  const noReload = await run(real.split("location.reload()").join("location.assign(location.href)"));
  if (!noReload.warnings.some((w) => /reload/i.test(w))) return broken("a client with no reload after the ping is transformed with " + (noReload.warnings.length ? "only " + JSON.stringify(noReload.warnings) : "no warning"));
  return held("hmrClient and activeHmrClient each give 1 " + MARK + " and 1 " + KEPT + "; a missing after-update call warns " + JSON.stringify(noAfter.warnings.find((w) => /after.?update|notifyListeners/i.test(w)).slice(0, 120)) + "; a missing reload warns");
});
