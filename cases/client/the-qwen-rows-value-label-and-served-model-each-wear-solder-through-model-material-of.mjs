// protects: server/modules/self-hosted/qwen-colab-endpoint.ts, src/shared/modelLabels.ts
// writes: none
// solder-core phase 5 (seam 4 joined to seam 5): every name the self-hosted row reaches a screen by — its stored value, its label
// QWEN_COLAB_LABEL ('Qwen4 (Local)'), the two joined as the chat's core hands them to the rule, and the served model's default name —
// reads 'solder' through modelMaterialOf, while a Claude name keeps its family and an empty one reads mercury.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { runCase, held, broken, CannotRun } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ROOT = REPO;
const ENDPOINT = "server/modules/self-hosted/qwen-colab-endpoint.ts";
const LABELS = "src/shared/modelLabels.ts";
const constOf = (src, name) => { const m = src.match(new RegExp(`const ${name}\\s*=\\s*'([^']*)'`)); return m ? m[1] : null; };

async function loadLabels() {
  let ts;
  try { ts = createRequire(path.join(REPO, "package.json"))("typescript"); }
  catch (e) { throw new CannotRun(`the repo's typescript would not load — ${e.message}`); }
  const js = ts.transpileModule(fs.readFileSync(path.join(ROOT, LABELS), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText.replace(/^import[\s\S]*?from\s*['"][^'"]+['"];?/gm, "");
  const mod = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  if (typeof mod.modelMaterialOf !== "function") throw new CannotRun("modelLabels.ts exports no modelMaterialOf");
  return mod.modelMaterialOf;
}

await runCase(async () => {
  const src = fs.readFileSync(path.join(ROOT, ENDPOINT), "utf8");
  const value = constOf(src, "QWEN_COLAB_MODEL_VALUE");
  const label = constOf(src, "QWEN_COLAB_LABEL");
  const served = constOf(src, "DEFAULT_MODEL");
  const materialOf = await loadLabels();
  const wrong = [];
  if (value !== "qwen-colab") wrong.push(`the stored value is ${value}, not qwen-colab`);
  if (label !== "Qwen4 (Local)") wrong.push(`QWEN_COLAB_LABEL is ${JSON.stringify(label)}, not "Qwen4 (Local)"`);
  const names = [value, label, value && label ? `${value} ${label}` : null, served].filter(Boolean);
  for (const name of names) { const m = materialOf(name); if (m !== "solder") wrong.push(`${JSON.stringify(name)} reads ${m}, not solder`); }
  for (const [name, want] of [["claude-opus-5-5", "tube"], ["claude-haiku-5-5", "wire"], ["claude-sonnet-5-5", "plasma"], ["", "mercury"]]) {
    const m = materialOf(name); if (m !== want) wrong.push(`${JSON.stringify(name)} reads ${m}, not ${want}`);
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held(`${names.map((n) => JSON.stringify(n)).join(", ")} read solder; opus tube, haiku wire, sonnet plasma, empty mercury`);
});