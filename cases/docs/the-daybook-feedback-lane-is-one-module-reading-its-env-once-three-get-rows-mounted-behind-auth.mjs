// protects: server/modules/daybook-feedback/, server/index.ts
// writes: none
//
// The daybook-feedback lane stays one module under INV-8633's rules, read as it stands: index.ts exports only createDaybookFeedbackModule;
// only the module file reads DAYBOOK_URL / DAYBOOK_ENV_FILE / DAYBOOK_FOLDER (with their three defaults) and builds the one lane,
// labelled 'daybook-feedback'; no file names the secret; the routes file declares exactly three GET rows over lane 'daybook-feedback'
// and prefix '/api/internal/feedback' (the id at most ten digits); server/index.ts mounts it behind authenticateToken after the
// scheduling-report lane.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIR = "server/modules/daybook-feedback";
const FILES = ["daybook-feedback.module.ts", "daybook-feedback.routes.ts", "daybook-feedback.acts.ts", "index.ts"];
const codeOf = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const read = (p) => codeOf(fs.readFileSync(path.join(ROOT, p), "utf8"));

runCase(async () => {
  const wrong = [];
  const text = {};
  for (const f of FILES) { try { text[f] = read(DIR + "/" + f); } catch { return broken(DIR + "/" + f + " is not on disk"); } }
  const exported = text["index.ts"].split("\n").filter((l) => /^\s*export\b/.test(l) && !/^\s*export\s+type\b/.test(l));
  if (exported.length !== 1 || !/createDaybookFeedbackModule/.test(exported[0])) wrong.push("index.ts exports " + JSON.stringify(exported));
  const readers = FILES.filter((f) => /process\.env\.DAYBOOK_/.test(text[f]));
  if (readers.join(",") !== "daybook-feedback.module.ts") wrong.push("DAYBOOK_* is read in " + JSON.stringify(readers));
  const mod = text["daybook-feedback.module.ts"];
  for (const v of ["DAYBOOK_URL", "DAYBOOK_ENV_FILE", "DAYBOOK_FOLDER", "http://127.0.0.1:8020", "/home/lyphe/.claude/gina/.internal.env", "/home/lyphe/.claude/gina'"]) if (!mod.includes(v)) wrong.push("the module does not name " + v);
  if (!/createShadowConnectorLane\(/.test(mod) || !/'daybook-feedback'/.test(mod)) wrong.push("the module builds no lane labelled 'daybook-feedback'");
  const builders = FILES.filter((f) => f !== "daybook-feedback.module.ts" && /createShadowConnectorLane\(/.test(text[f]));
  if (builders.length) wrong.push("a lane is also built in " + builders.join(", "));
  const secret = FILES.filter((f) => /EIS_INTERNAL_SECRET|X-Internal-Secret/i.test(text[f]));
  if (secret.length) wrong.push("the secret is named in " + secret.join(", "));
  const routes = text["daybook-feedback.routes.ts"];
  const rows = [...routes.matchAll(/method:\s*'(\w+)'\s*,\s*route:\s*'([^']+)'[^}]*?expect:\s*'(\w+)'/g)].map((m) => m[1] + " " + m[2] + " " + m[3]);
  if (JSON.stringify(rows) !== JSON.stringify(["get /notes json", "get /notes/:id json", "get /feed stream"])) wrong.push("the routes file declares " + JSON.stringify(rows));
  if ((routes.match(/method:\s*'/g) || []).length !== 3) wrong.push("the routes file holds " + (routes.match(/method:\s*'/g) || []).length + " method rows, not 3");
  if (!/lane:\s*'daybook-feedback'/.test(routes) || !routes.includes("/api/internal/feedback")) wrong.push("the routes file does not name lane 'daybook-feedback' over /api/internal/feedback");
  if (!/\{1,10\}/.test(routes)) wrong.push("the id is not held to {1,10} digits");
  if (!/30_?000/.test(routes) || !/10_?000/.test(routes)) wrong.push("the 30 s read and 10 s connect bounds are not named");
  const index = read("server/index.ts");
  const mount = index.search(/app\.use\(\s*'\/api\/daybook-feedback',\s*authenticateToken,\s*\w+\.router\s*\)/);
  const sched = index.search(/app\.use\(\s*'\/api\/scheduling-report',\s*authenticateToken/);
  if (mount < 0) wrong.push("server/index.ts does not mount /api/daybook-feedback behind authenticateToken");
  else if (sched < 0 || mount < sched) wrong.push("the mount is not beside, after, the scheduling-report lane");
  if (wrong.length) return broken(wrong.slice(0, 4).join("; "));
  return held("one export; one env reader with the three defaults and the one lane labelled daybook-feedback; no file names the secret; three GET rows (notes, notes/:id json, feed stream); mounted behind authenticateToken after scheduling-report");
});
