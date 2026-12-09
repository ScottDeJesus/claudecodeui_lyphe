// protects: server/modules/proving-views/, server/index.ts, src/shared/api.ts
// writes: none
//
// The proving-views lanes stay one module that is cheap to remove, under INV-8633's rules 3 and 4: its index.ts exports only
// createProvingViewsModule; only proving-views.module.ts reads SHADOW_CONNECTOR_URL / SHADOW_CONNECTOR_ENV_FILE, and it builds
// three lanes with their own labels; the three routes files declare exactly seven rows, none of them ai-activated;
// server/index.ts mounts the router behind authenticateToken; api.provingViews in src/shared/api.ts names the seven paths.
// Reads the files as they stand; writes nothing.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIR = "server/modules/proving-views";
const LABELS = ["proving-bulletin-compare", "proving-codex-review", "proving-shadow-scoreboard"];
const PATHS = ["/api/proving-views/bulletin-compare/carriers", "/bulletin-compare/rules", "/bulletin-compare/pdf/", "/codex-review/queue", "/codex-review/curate", "/shadow-scoreboard/scoreboard", "/shadow-scoreboard/job/"];
const MOUNT = /app\.use\(\s*'\/api\/proving-views',\s*authenticateToken,\s*provingViews\.router\s*\)/;
const fileText = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const codeOf = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

runCase(async () => {
  const wrong = [];
  let files;
  try { files = fs.readdirSync(path.join(ROOT, DIR)).filter((f) => f.endsWith(".ts")); } catch { return broken(DIR + " is not on disk"); }
  const exported = codeOf(fileText(DIR + "/index.ts")).split("\n").filter((line) => /^\s*export\b/.test(line));
  if (exported.length !== 1 || !/export\s*\{\s*createProvingViewsModule\s*\}/.test(exported[0])) wrong.push("index.ts exports " + JSON.stringify(exported));
  const readers = files.filter((f) => /process\.env\.SHADOW_CONNECTOR_(URL|ENV_FILE)/.test(codeOf(fileText(DIR + "/" + f))));
  if (readers.join(",") !== "proving-views.module.ts") wrong.push("the connector's env is read in " + JSON.stringify(readers));
  const moduleCode = files.includes("proving-views.module.ts") ? codeOf(fileText(DIR + "/proving-views.module.ts")) : "";
  if (!/createShadowConnectorLane\(/.test(moduleCode)) wrong.push("the module builds no lane");
  const otherBuilders = files.filter((f) => f !== "proving-views.module.ts" && /createShadowConnectorLane\(/.test(codeOf(fileText(DIR + "/" + f))));
  if (otherBuilders.length > 0) wrong.push("a lane is also built in " + otherBuilders.join(", "));
  const missing = LABELS.filter((label) => !moduleCode.includes("'" + label + "'"));
  if (missing.length > 0) wrong.push("the module names no label " + missing.join(", "));
  const routeFiles = files.filter((f) => f.endsWith(".routes.ts"));
  let rows = 0;
  for (const f of routeFiles) {
    const text = codeOf(fileText(DIR + "/" + f));
    rows += (text.match(/method:\s*'(get|post|put|patch|delete)'/g) || []).length;
    if (/ai-activated/.test(text)) wrong.push(f + " names ai-activated");
  }
  if (routeFiles.length !== 3 || rows !== 7) wrong.push(routeFiles.length + " routes files declaring " + rows + " rows, not 3 and 7");
  if (!MOUNT.test(codeOf(fileText("server/index.ts")))) wrong.push("server/index.ts does not mount /api/proving-views behind authenticateToken");
  const apiText = fileText("src/shared/api.ts");
  const at = apiText.indexOf("provingViews: {");
  const block = at < 0 ? "" : apiText.slice(at, at + 6000);
  const unnamed = PATHS.filter((p) => !block.includes(p));
  if (at < 0) wrong.push("src/shared/api.ts has no provingViews block");
  else if (unnamed.length > 0) wrong.push("api.provingViews names no " + unnamed.join(", "));
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("one export; one env reader and lane builder; three labels; " + rows + " rows in " + routeFiles.length + " routes files; mounted behind authenticateToken; api.provingViews names the seven paths");
});
