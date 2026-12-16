// protects: src/shared/modelLabels.ts
// writes: none
// Promise: a model served from this box wears Solder by its name. modelMaterialOf answers 'solder' for any name carrying a word of
// the exported, lower-case LOCAL_MODEL_NAMES (it holds 'qwen'), before the Claude families, which keep tube, wire, plasma and mercury.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { runCase, held, broken, CannotRun } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ROOT = REPO;

// Transpiled from disk with the repo's own typescript and loaded from a data: URL: the module's one import is a type.
async function loadLabels() {
  const file = path.join(ROOT, "src/shared/modelLabels.ts");
  let ts;
  try { ts = createRequire(path.join(REPO, "package.json"))("typescript"); }
  catch (e) { throw new CannotRun(`the repo's typescript would not load — ${e.message}`); }
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText.replace(/^import[\s\S]*?from\s*['"][^'"]+['"];?/gm, "");
  const mod = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  if (typeof mod.modelMaterialOf !== "function") throw new CannotRun("modelLabels.ts exports no modelMaterialOf");
  return mod;
}

const WANT = [
  ["qwen-colab", "solder"],
  ["qwen4-35b-a3b-abliterated", "solder"],
  ["Qwen4 (Local)", "solder"],
  ["QWEN9-LOCAL", "solder"],
  ["qwen-opus-distill", "solder"],
  ["claude-opus-5-5", "tube"],
  ["claude-haiku-5-5", "wire"],
  ["claude-sonnet-5-5", "plasma"],
  ["claude-fable-5-2", "mercury"],
  ["deepseek-v4-pro", "mercury"],
  ["", "mercury"],
];

await runCase(async () => {
  const mod = await loadLabels();
  const wrong = [];
  const list = mod.LOCAL_MODEL_NAMES;
  if (!Array.isArray(list)) wrong.push("LOCAL_MODEL_NAMES is not exported as a list");
  else {
    if (!list.includes("qwen")) wrong.push(`LOCAL_MODEL_NAMES ${JSON.stringify(list)} holds no 'qwen'`);
    const bad = list.filter((w) => typeof w !== "string" || !w || w !== w.toLowerCase());
    if (bad.length) wrong.push(`LOCAL_MODEL_NAMES words not lower case: ${JSON.stringify(bad)}`);
  }
  for (const [name, want] of WANT) {
    const got = mod.modelMaterialOf(name);
    if (got !== want) wrong.push(`${JSON.stringify(name)} -> ${got} (want ${want})`);
  }
  if (wrong.length) return broken(`modelLabels.ts: ${wrong.join("; ")}`);
  return held(`modelLabels.ts: LOCAL_MODEL_NAMES ${JSON.stringify(list)}; ${WANT.length} names, qwen-colab/qwen4-35b-a3b-abliterated/Qwen4 (Local) -> solder, opus/haiku/sonnet -> tube/wire/plasma, others mercury`);
});
