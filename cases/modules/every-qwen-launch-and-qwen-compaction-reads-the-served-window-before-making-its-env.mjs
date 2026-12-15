// protects: server/modules/providers/list/claude/claude-runtime.provider.js, server/modules/compaction/compaction-summarizer.ts, server/modules/self-hosted/index.ts
// writes: none
// The read before the env (ssd-context-store, interface E): every place the server builds a Qwen launch env
// (mapCliOptionsToSDK, which calls qwenColabLaunchEnv) or a Qwen summarize env (qwenColabSummarizeEnv) awaits
// readQwenColabServedWindow() first, within the LOOKBACK lines above the call, so the window it carries is the one the
// server serves now. qwenColabLaunchEnv is built nowhere but the Claude runtime provider. Source read from disk only.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SERVER = path.join(ROOT, "server");
const ENDPOINT_REL = "server/modules/self-hosted/qwen-colab-endpoint.ts";
const PROVIDER_REL = "server/modules/providers/list/claude/claude-runtime.provider.js";
const LOOKBACK = 15;
const READ = /\bawait\s+readQwenColabServedWindow\s*\(\s*\)/;
const COMMENT = /^\s*(\/\/|\*|\/\*)/;
const SKIP_DIR = new Set(["node_modules", "dist", "build"]);

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIR.has(e.name) || e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (/\.(ts|js|mjs|cjs|tsx)$/.test(e.name) && !/\.d\.ts$|\.test\.|\.spec\./.test(e.name)) yield p;
  }
}

runCase(async () => {
  if (!fs.existsSync(path.join(ROOT, PROVIDER_REL))) return cannotRun(PROVIDER_REL + " is not on disk");
  const wrong = [];
  const sites = [];
  for (const file of walk(SERVER)) {
    const rel = path.relative(ROOT, file).split(path.sep).join("/");
    if (rel === ENDPOINT_REL) continue;
    const lines = fs.readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (COMMENT.test(line)) return;
      const where = `${rel}:${i + 1}`;
      const launch = /\bmapCliOptionsToSDK\s*\(/.test(line) && !/function\s+mapCliOptionsToSDK|mapCliOptionsToSDK\s*=/.test(line);
      const summarize = /\bqwenColabSummarizeEnv\s*\(/.test(line) && !/function\s+qwenColabSummarizeEnv/.test(line);
      if (/\bqwenColabLaunchEnv\s*\(/.test(line) && !/function\s+qwenColabLaunchEnv/.test(line) && rel !== PROVIDER_REL) {
        wrong.push(`${where} builds a Qwen launch env outside the provider's launch, which is the one place the window is read first`);
      }
      if (!launch && !summarize) return;
      const above = lines.slice(Math.max(0, i - LOOKBACK), i);
      const ok = above.some((l) => !COMMENT.test(l) && READ.test(l));
      sites.push(`${where} ${launch ? "launch" : "summarize"} ${ok ? "after the read" : "UNREAD"}`);
      if (!ok) wrong.push(`${where} makes the ${launch ? "launch" : "summarize"} env with no await readQwenColabServedWindow() in the ${LOOKBACK} lines above it`);
    });
  }
  if (!sites.some((s) => s.includes(" launch "))) wrong.push("no call of mapCliOptionsToSDK was found under server/: the launch site moved, so this case must be told where");
  if (!sites.some((s) => s.includes(" summarize "))) wrong.push("no call of qwenColabSummarizeEnv was found under server/: the compaction site moved");
  const index = path.join(ROOT, "server/modules/self-hosted/index.ts");
  if (!fs.existsSync(index) || !/\breadQwenColabServedWindow\b/.test(fs.readFileSync(index, "utf8"))) {
    wrong.push("self-hosted/index.ts does not re-export readQwenColabServedWindow");
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held(`every Qwen env site awaits the served-window read first: ${sites.join("; ")}`);
});