// protects: server/index.ts, server/modules/rules/, server/modules/auth/auth.middleware.ts
// writes: none
// The Rules lane is behind sign-in through its mount, never through its files: server/index.ts holds
// app.use('/api/rules', authenticateToken, createRulesModule()) once, no file under server/modules/rules imports the guard, and
// the running server answers GET /api/rules/hooks 401 with no token and 200 { events } with the checks token, one event per
// [[event]] of the manifest it reads (~/.claude/hooks/HOOKS.toml), which is read and never written.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { api, apiWithNoToken } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const ROUTE = "/api/rules/hooks";
const MOUNT = "app.use('/api/rules', authenticateToken, createRulesModule());";
const IMPORTS_GUARD = /^\s*import\b[^;]*?\bauthenticateToken\b[^;]*?\bfrom\b/ms;

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? files(full) : [full];
  });
}

runCase(async () => {
  const index = fs.readFileSync(path.join(REPO, "server/index.ts"), "utf8");
  const mounts = index.split("\n").filter((line) => line.trim() === MOUNT).length;
  if (mounts !== 1) return broken("server/index.ts holds " + mounts + " lines reading " + MOUNT);
  const lane = path.join(REPO, "server/modules/rules");
  if (!fs.existsSync(lane)) return broken("server/modules/rules is not there");
  const guarded = files(lane).filter((file) => /\.(ts|mts|js|mjs)$/.test(file) && IMPORTS_GUARD.test(fs.readFileSync(file, "utf8")));
  if (guarded.length > 0) return broken("these files of the lane import authenticateToken: " + guarded.map((file) => path.relative(REPO, file)).join(", "));

  const signedOut = await apiWithNoToken(ROUTE, { judge401: false });
  if (signedOut.status !== 401) return broken("GET " + ROUTE + " with no token answered " + signedOut.status + ", not 401");
  const signedIn = await api(ROUTE);
  if (signedIn.status !== 200) return broken("GET " + ROUTE + " with the checks token answered " + signedIn.status + ", not 200");
  const events = signedIn.json?.events;
  const manifest = fs.readFileSync(path.join(os.homedir(), ".claude", "hooks", "HOOKS.toml"), "utf8");
  const declared = (manifest.match(/^\[\[event\]\]\s*$/gm) ?? []).length;
  if (!Array.isArray(events)) return broken("GET " + ROUTE + " answered 200 with no events array");
  if (events.length !== declared) return broken("GET " + ROUTE + " answered " + events.length + " events; HOOKS.toml declares " + declared);
  const odd = events.find((event) => typeof event?.name !== "string" || !Array.isArray(event?.rows));
  if (odd) return broken("an event is not { name, rows[] }: " + JSON.stringify(odd).slice(0, 200));
  return held("one guarded mount, no lane file imports the guard; GET " + ROUTE + " 401 with no token, 200 with " + events.length + " events (HOOKS.toml declares " + declared + ")");
});
