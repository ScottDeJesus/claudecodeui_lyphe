// protects: vite.config.js
// writes: none
//
// The repo's vite.config.js loaded as `vite preview` loads it (command serve, mode production, isPreview true), once in
// each of two child processes → the cacheDir each process gets → both the same folder. Vite 8's command lock writes
// <cacheDir>/lock/<hash>.json for every preview without --bypass-lock and never removes the folder on exit, so a cacheDir
// that names the process (os.tmpdir()/cloudcli-vite-preview-<pid>) leaves one dead folder behind per preview started.
// Nothing is started or bound: the config is only loaded, which bundles it the way the other config cases do.

import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CONFIG = path.join(REPO, "vite.config.js");
const LOAD = [
  "const { loadConfigFromFile } = await import(process.env.CASE_VITE_URL);",
  "const env = { command: 'serve', mode: 'production', isSsrBuild: false, isPreview: true };",
  "const got = await loadConfigFromFile(env, process.env.CASE_CONFIG, process.env.CASE_ROOT, 'silent');",
  "process.stdout.write('\\n' + JSON.stringify({ pid: process.pid, cacheDir: got && got.config ? got.config.cacheDir ?? null : 'no config' }) + '\\n');",
  "process.exit(0);",
].join("\n");

function loadInChild(viteUrl) {
  return new Promise((ok, no) => {
    execFile(process.execPath, ["--input-type=module", "-e", LOAD], {
      cwd: REPO, timeout: 90000, maxBuffer: 4 << 20,
      env: { ...process.env, CASE_VITE_URL: viteUrl, CASE_CONFIG: CONFIG, CASE_ROOT: REPO },
    }, (error, stdout, stderr) => {
      const last = String(stdout).trim().split("\n").pop() || "";
      try { return ok(JSON.parse(last)); } catch { return no(new Error("the config load printed no answer: " + (error ? error.message : "") + " " + String(stderr).slice(0, 300))); }
    });
  });
}

runCase(async () => {
  const viteUrl = import.meta.resolve("vite");
  const a = await loadInChild(viteUrl);
  const b = await loadInChild(viteUrl);
  if (a.cacheDir === "no config" || b.cacheDir === "no config") throw new Error("vite.config.js did not load as a preview config");
  const where = (x) => (x.cacheDir == null ? "Vite's default" : path.resolve(REPO, String(x.cacheDir)));
  const named = [a, b].filter((x) => x.cacheDir != null && String(x.cacheDir).split(/[\\/_-]/).includes(String(x.pid)));
  if (named.length) return broken("vite.config.js: a vite preview gets a cacheDir named for its own process (" + named.map((x) => "pid " + x.pid + " → " + where(x)).join(", ") + "), a folder Vite's command lock leaves behind under " + os.tmpdir() + " when the preview exits");
  if (where(a) !== where(b)) return broken("vite.config.js: two vite preview processes get different cacheDirs (" + where(a) + " and " + where(b) + "), one folder left behind per preview");
  return held("two vite preview loads of vite.config.js (pids " + a.pid + ", " + b.pid + ") share one cacheDir: " + where(a));
});
