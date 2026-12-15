// protects: src/modules/chat/utils/chatExport.ts
// writes: none
// Promise: an accented session title becomes an export filename whose words keep their base letters with
// no dash inside them (NFKD's combining marks are dropped, not turned into dashes); plain titles unchanged.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { runCase, held, broken, CannotRun } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

// The module is transpiled from disk with the repo's own typescript and loaded from a data: URL with its
// imports dropped: toExportFileStem is pure, and the export builders it sits beside are never called here.
async function loadStem() {
  const file = path.join(REPO, "src/modules/chat/utils/chatExport.ts");
  let ts;
  try { ts = createRequire(path.join(REPO, "package.json"))("typescript"); }
  catch (e) { throw new CannotRun(`the repo's typescript would not load — ${e.message}`); }
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText.replace(/^import[\s\S]*?from\s*['"][^'"]+['"];?/gm, "");
  const mod = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  if (typeof mod.toExportFileStem !== "function") throw new CannotRun("chatExport.ts exports no toExportFileStem");
  return mod.toExportFileStem;
}

const AT = new Date("2026-12-14T12:00:00Z");
const D = "2026-12-14";
const WANT = [
  ["Résumé review", `resume-review-${D}`],
  ["Naïve café fix", `naive-cafe-fix-${D}`],
  ["Ação", `acao-${D}`],
  ["Résumé review".normalize("NFD"), `resume-review-${D}`],
  ["हिन्दी नमस्ते", `हनद-नमसत-${D}`],
  ['Fix /api/foo "bar" bug', `fix-api-foo-bar-bug-${D}`],
  ["", `conversation-${D}`],
];

await runCase(async () => {
  const toExportFileStem = await loadStem();
  const wrong = [];
  for (const [title, want] of WANT) {
    const got = toExportFileStem(title, AT);
    if (got !== want) wrong.push(`${JSON.stringify(title)} -> ${got} (want ${want})`);
  }
  if (wrong.length) return broken(`chatExport.ts toExportFileStem: ${wrong.join("; ")}`);
  return held(`chatExport.ts toExportFileStem: ${WANT.length} titles fold to base letters, e.g. Résumé review -> resume-review-${D}`);
});
