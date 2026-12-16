// protects: src/modules/at-work/hooks/useAtWorkRoster.ts, src/shared/modelLabels.ts
// writes: none
// solder-core phase 5 (seam 5 joined to At Work): a heal's builder line names its model by a word, and the words are the house's
// six plus LOCAL_MODEL_NAMES's, so a local model's builder line yields its name, that name wears Solder, and a word added to the
// list (and only there) is found. modelInWords and the pattern it reads are cut from the hook's source and run in node's vm.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { runCase, held, broken, CannotRun } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ROOT = REPO;
const HOOK = "src/modules/at-work/hooks/useAtWorkRoster.ts";
const LABELS = "src/shared/modelLabels.ts";
const LINES = [
  ["hephaestus · qwen4-35b-a3b-abliterated", "qwen4-35b-a3b-abliterated"],
  ["hephaestus · deepseek-v4", "deepseek-v4"],
  ["athena · claude-opus-5-5", "claude-opus-5-5"],
  ["hephaestus", null],
];
const firstLine = (e) => String(e?.message ?? e).split("\n")[0];

function typescript() {
  try { return createRequire(path.join(REPO, "package.json"))("typescript"); }
  catch (e) { throw new CannotRun(`the repo's typescript would not load — ${e.message}`); }
}
const toJs = (ts, src) => ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;

/** One top-level declaration of `name`, from its first line to where its brackets close, without `export`. */
function cut(src, name) {
  const lines = src.split("\n");
  const at = lines.findIndex((l) => new RegExp(`^(export )?(function|const|let) ${name}\\b`).test(l));
  if (at < 0) return null;
  let depth = 0;
  for (let j = at; j < lines.length; j++) {
    for (const ch of lines[j].replace(/\/\/.*$/, "")) { if ("([{".includes(ch)) depth++; else if (")]}".includes(ch)) depth--; }
    if (depth <= 0 && /[;}]\s*$/.test(lines[j])) return lines.slice(at, j + 1).join("\n").replace(/^export /, "");
  }
  return null;
}

async function loadLabels(ts) {
  const js = toJs(ts, fs.readFileSync(path.join(ROOT, LABELS), "utf8")).replace(/^import[\s\S]*?from\s*['"][^'"]+['"];?/gm, "");
  return import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
}

/** modelInWords as the hook declares it, its pattern built over `localNames`; null when the hook has none. */
function wordReader(ts, src, localNames) {
  const fn = cut(src, "modelInWords");
  if (!fn) return null;
  const pieces = ["escapeForPattern", "MODEL_WORD_PATTERN"].map((n) => cut(src, n)).filter(Boolean);
  const stand = pieces.some((p) => /escapeForPattern\b/.test(p.split("\n")[0])) ? ""
    : "function escapeForPattern(s) { return String(s).replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&'); }\n";
  const box = { LOCAL_MODEL_NAMES: localNames, result: null };
  vm.runInNewContext(toJs(ts, stand + pieces.join("\n") + "\n" + fn) + "\nresult = modelInWords;", box);
  return box.result;
}

await runCase(async () => {
  const ts = typescript();
  const src = fs.readFileSync(path.join(ROOT, HOOK), "utf8");
  const labels = await loadLabels(ts);
  const local = Array.isArray(labels.LOCAL_MODEL_NAMES) ? [...labels.LOCAL_MODEL_NAMES] : [];
  const wrong = [];
  if (!local.includes("qwen")) wrong.push(`LOCAL_MODEL_NAMES is ${JSON.stringify(labels.LOCAL_MODEL_NAMES)}, not carrying qwen`);
  try {
    const read = wordReader(ts, src, local);
    if (!read) return broken(`${HOOK} declares no modelInWords`);
    for (const [line, want] of LINES) { const got = read(line); if (got !== want) wrong.push(`${JSON.stringify(line)} -> ${got} (want ${want})`); }
    const qwen = read(LINES[0][0]);
    const mat = typeof labels.modelMaterialOf === "function" ? labels.modelMaterialOf(String(qwen ?? "")) : "no modelMaterialOf";
    if (mat !== "solder") wrong.push(`modelMaterialOf(${qwen}) is ${mat}, not solder`);
    if (read("hephaestus · gemma-4-9b") !== null) wrong.push("gemma is found before the list carries it");
    const g = wordReader(ts, src, [...local, "gemma"])("hephaestus · gemma-4-9b");
    if (g !== "gemma-4-9b") wrong.push(`with gemma added to LOCAL_MODEL_NAMES only, the line reads ${g}, not gemma-4-9b`);
    if (wrong.length) return broken(`modelInWords: ${wrong.join("; ")}`);
    return held(`modelInWords: 'hephaestus · qwen4-35b-a3b-abliterated' -> ${qwen} (solder); deepseek-v4, claude-opus-5-5 and null as before; a word added to LOCAL_MODEL_NAMES alone is found`);
  } catch (e) {
    return broken(`modelInWords would not run as the hook declares it: ${firstLine(e)}${wrong.length ? "; " + wrong.join("; ") : ""}`);
  }
});