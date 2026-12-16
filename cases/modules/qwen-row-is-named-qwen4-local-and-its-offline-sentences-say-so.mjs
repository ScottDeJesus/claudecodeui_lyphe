// protects: server/modules/self-hosted/qwen-colab-endpoint.ts, server/modules/providers/list/claude/claude-model-options.ts
// writes: none
// Promise: the self-hosted row is named "Qwen4 (Local)": QWEN_COLAB_LABEL is that name, QwenColabOfflineError's two sentences
// name the row by it, and qwenColabOption describes the row as 'Self-hosted on this box'.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { runCase, held, broken, CannotRun } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ROOT = REPO;
const URL_SEEN = "http://127.0.0.1:9";

// The endpoint module transpiled from disk, its one import (lean-context) stood in for: nothing it serves is called here.
async function loadEndpoint() {
  const file = path.join(ROOT, "server/modules/self-hosted/qwen-colab-endpoint.ts");
  let ts;
  try { ts = createRequire(path.join(REPO, "package.json"))("typescript"); }
  catch (e) { throw new CannotRun(`the repo's typescript would not load — ${e.message}`); }
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText.replace(/^import[\s\S]*?from\s*['"][^'"]+['"];?/gm, "");
  const stand = "const leanBaseUrl = () => 'http://127.0.0.1:0'; const withLeanUpstreamHeader = (x) => x;\n";
  const mod = await import("data:text/javascript;base64," + Buffer.from(stand + js).toString("base64"));
  if (typeof mod.QwenColabOfflineError !== "function") throw new CannotRun("qwen-colab-endpoint.ts exports no QwenColabOfflineError");
  return mod;
}

await runCase(async () => {
  const mod = await loadEndpoint();
  const wrong = [];
  if (mod.QWEN_COLAB_LABEL !== "Qwen4 (Local)") wrong.push(`QWEN_COLAB_LABEL is ${JSON.stringify(mod.QWEN_COLAB_LABEL)}`);
  const down = new mod.QwenColabOfflineError(URL_SEEN, null, null).message;
  const wantDown = `Qwen4 (Local) isn't running — start it first (nothing answered at ${URL_SEEN}).`;
  if (down !== wantDown) wrong.push(`not answering reads ${JSON.stringify(down)}`);
  const unready = new mod.QwenColabOfflineError(URL_SEEN, 502, null).message;
  const wantUnready = `Qwen4 (Local) isn't ready — ${URL_SEEN} answered 502; try again shortly.`;
  if (unready !== wantUnready) wrong.push(`not ready reads ${JSON.stringify(unready)}`);
  const options = fs.readFileSync(path.join(ROOT, "server/modules/providers/list/claude/claude-model-options.ts"), "utf8");
  const fn = options.match(/function qwenColabOption\(\)[\s\S]*?\n\}/);
  if (!fn) throw new CannotRun("claude-model-options.ts has no qwenColabOption()");
  const desc = fn[0].match(/description:\s*(['"`])(.*?)\1/);
  if (!desc || desc[2] !== "Self-hosted on this box") wrong.push(`qwenColabOption's description is ${desc ? JSON.stringify(desc[2]) : "absent"}`);
  if (wrong.length) return broken(`the Qwen row: ${wrong.join("; ")}`);
  return held(`the Qwen row: label "Qwen4 (Local)", described "Self-hosted on this box"; offline: ${JSON.stringify(down)} / ${JSON.stringify(unready)}`);
});
