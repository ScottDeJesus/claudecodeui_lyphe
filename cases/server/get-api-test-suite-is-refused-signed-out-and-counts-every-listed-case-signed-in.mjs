// protects: server/index.ts, server/modules/test-suite/test-suite.module.ts, server/modules/test-suite/test-suite.routes.ts, server/modules/auth/auth.middleware.ts
// writes: none
// The test suite's routes are live behind sign-in through their mount (test-suite-screen, seam C): server/index.ts mounts
// the module's router once as app.use('/api/test-suite', authenticateToken, testSuite.router), starts and stops it, and no
// file under server/modules/test-suite imports the guard; the running server answers GET /api/test-suite 401 with no
// token and, with the checks token and fresh=1, 200 with a summary counting as many cases as the house's cases door lists.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { api, apiWithNoToken } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const INDEX = path.join(REPO, "server/index.ts");
const LANE = path.join(REPO, "server/modules/test-suite");
const ROUTE = "/api/test-suite";
const MOUNT = /^\s*app\.use\(\s*'\/api\/test-suite'\s*,\s*authenticateToken\s*,\s*testSuite\.router\s*\);?\s*$/;
const IMPORTS_GUARD = /^\s*import\b[^;]*?\bauthenticateToken\b[^;]*?\bfrom\b/ms;

runCase(async () => {
  const index = fs.readFileSync(INDEX, "utf8").split("\n");
  const mounts = index.filter((line) => MOUNT.test(line)).length;
  if (mounts !== 1) return broken("server/index.ts holds " + mounts + " guarded mounts of " + ROUTE + ", not 1");
  for (const call of ["testSuite.start()", "testSuite.stop()"]) {
    if (!index.some((line) => line.includes(call))) return broken("server/index.ts never calls " + call);
  }
  if (!fs.existsSync(LANE)) return broken("server/modules/test-suite is not there");
  const guarded = fs.readdirSync(LANE).filter((name) => /\.(ts|mts|js|mjs)$/.test(name) && IMPORTS_GUARD.test(fs.readFileSync(path.join(LANE, name), "utf8")));
  if (guarded.length > 0) return broken("these files of the lane import authenticateToken: " + guarded.join(", "));

  const signedOut = await apiWithNoToken(ROUTE, { judge401: false });
  if (signedOut.status !== 401) return broken("GET " + ROUTE + " with no token answered " + signedOut.status + ", not 401");
  const signedIn = await api(ROUTE + "?fresh=1");
  if (signedIn.status !== 200) return broken("GET " + ROUTE + "?fresh=1 with the checks token answered " + signedIn.status + ": " + JSON.stringify(signedIn.json).slice(0, 200));
  const counted = signedIn.json?.total?.cases;
  const sessionless = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("CLAUDE")));
  const body = JSON.parse(execFileSync(path.join(os.homedir(), ".claude", "scripts", "cases"), ["list", "--json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 90000, env: sessionless }));
  const listed = Array.isArray(body) ? body.length : Array.isArray(body?.cases) ? body.cases.length : -1;
  if (counted !== listed) return broken("GET " + ROUTE + " counted " + counted + " cases; cases list --json prints " + listed);
  const stats = signedIn.json?.stats;
  if (!(stats?.ok === true || (stats?.ok === false && typeof stats.error === "string"))) return broken("the summary's stats part is neither a value nor a sentence: " + JSON.stringify(stats).slice(0, 160));
  return held("one guarded mount, started and stopped, no lane file imports the guard; GET " + ROUTE + " 401 with no token, 200 with " + counted + " cases (the door lists " + listed + "), stats ok " + stats.ok);
});
