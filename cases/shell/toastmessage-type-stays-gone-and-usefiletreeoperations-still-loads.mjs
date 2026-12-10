// protects: src/modules/file-tree/hooks/useFileTreeOperations.ts
// writes: none
//
// Card "useFileTreeOperations.ts declares a ToastMessage type that nothing uses": useFileTreeOperations.ts:13 declared
// `export type ToastMessage = { message: string; type: 'success' | 'error' }`, which no file named. The card deletes it
// and keeps the showToast option, the live way toasts are sent. This case holds that: useFileTreeOperations.ts names no
// ToastMessage, no other tracked file outside cases/ names it, the options type still carries
// showToast: (message: string, type: 'success' | 'error') => void, DeleteConfirmation and useFileTreeOperations are still
// exported, and a signed-in page at 1440x900 and 390x844 imports the module from the dev client and it loads exporting
// useFileTreeOperations (a type-only line has no runtime trace, so the page proves the module still compiles and serves).
// FILE_TREE_OPS_FILE reads another copy of the source in place of the live file (the page import is always the live
// one). A BROKEN line names each thing found wrong. Nothing is written.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const REL = "src/modules/file-tree/hooks/useFileTreeOperations.ts";
const FILE = process.env.FILE_TREE_OPS_FILE || path.join(REPO, REL);
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

function gitGrep(args) {
  try {
    return execFileSync("git", ["grep", "-n", ...args], { cwd: REPO, encoding: "utf8" }).split("\n").filter(Boolean);
  } catch (error) {
    if (error.status === 1) return []; // git grep: no match
    throw error;
  }
}

// THE DEV SERVER'S DEPENDENCY CACHE is read before the code is judged (2026-12-09): another Vite process that writes
// node_modules/.vite under the running :5183 server leaves it handing out stale ?v= hashes, and every pre-bundled dep a
// lazily loaded screen imports then answers 504 Outdated Optimize Dep. That is the server's state, not the code: the
// case cannot run until the dev server restarts.
async function staleDeps(origin) {
  const seen = new Set();
  const stale = [];
  const queue = ["/src/main.tsx"];
  while (queue.length && seen.size < 3000) {
    const batch = queue.splice(0, 16).filter((u) => !seen.has(u));
    batch.forEach((u) => seen.add(u));
    const found = await Promise.all(batch.map(async (u) => {
      try {
        const r = await fetch(origin + u, { signal: AbortSignal.timeout(20000) });
        if (r.status === 504) { stale.push(u.split("?")[0].replace(/^.*\/deps\//, "")); return []; }
        if (!r.ok || u.includes("/.vite/deps/")) return [];
        return [...(await r.text()).matchAll(/(?:\bimport|\bfrom)\s*\(?\s*["'](\/[^"']+)["']/g)].map((m) => m[1]);
      } catch { return []; }
    }));
    for (const list of found) for (const u of list) if (!seen.has(u)) queue.push(u);
  }
  return stale;
}
const staleSaid = (stale) => "the dev server on :5183 serves a stale dependency cache: " + stale.length + " pre-bundled deps answer 504 Outdated Optimize Dep (" + stale.slice(0, 4).join(", ") + ") — another Vite process rewrote node_modules/.vite under it; restart the dev server — never a finding";

runCase(async (t) => {
  const stale = await staleDeps("http://127.0.0.1:5183");
  if (stale.length) return cannotRun(staleSaid(stale));
  const wrong = [];
  const said = [];
  const src = fs.readFileSync(FILE, "utf8");
  if (/\bToastMessage\b/.test(src)) wrong.push("useFileTreeOperations.ts still names ToastMessage");
  const others = gitGrep(["-w", "ToastMessage", "--", ".", ":!cases/", ":!" + REL]);
  if (others.length) wrong.push(`ToastMessage named at ${others.join(", ")}`);
  if (!/showToast:\s*\(message:\s*string,\s*type:\s*'success'\s*\|\s*'error'\)\s*=>\s*void/.test(src)) wrong.push("the showToast option no longer reads (message: string, type: 'success' | 'error') => void");
  if (!/export\s+type\s+DeleteConfirmation\b/.test(src)) wrong.push("DeleteConfirmation is no longer exported");
  if (!/export\s+(function|const)\s+useFileTreeOperations\b/.test(src)) wrong.push("useFileTreeOperations is no longer exported");
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const got = await page.evaluate(async (p) => {
      try { return { names: Object.keys(await import(p)) }; } catch (e) { return { error: String((e && e.message) || e).slice(0, 160) }; }
    }, "/" + REL);
    if (got.error) { wrong.push(`at ${size.name} the module would not load: ${got.error}`); continue; }
    if (!got.names.includes("useFileTreeOperations")) wrong.push(`at ${size.name} the module loads without useFileTreeOperations (exports: ${got.names.join(", ")})`);
    else said.push(`${size.name}: loads exporting ${got.names.join(", ")}`);
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held(`no file names ToastMessage, showToast and DeleteConfirmation stand, and ${said.join("; ")}`);
});
