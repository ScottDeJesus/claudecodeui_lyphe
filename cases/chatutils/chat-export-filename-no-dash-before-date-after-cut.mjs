// protects: src/modules/chat/utils/chatExport.ts
// writes: none
// Promise: when the 60-character cut of the filename slug lands on a dash, the dash is trimmed, so the
// export filename never holds '--' before the date.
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
const TITLES = [
  "a".repeat(59) + " bbbb cccc",
  "x".repeat(58) + " / yy zz",
  "Resume " + "q".repeat(52) + " tail words",
];

await runCase(async () => {
  const toExportFileStem = await loadStem();
  const wrong = [];
  for (const title of TITLES) {
    const got = toExportFileStem(title, AT);
    const slug = got.endsWith(`-${D}`) ? got.slice(0, -(D.length + 1)) : null;
    if (slug === null || got.includes("--") || slug.length > 60 || /-$/.test(slug))
      wrong.push(`${JSON.stringify(title.slice(0, 12) + "…")} -> ${got}`);
  }
  if (wrong.length) return broken(`chatExport.ts toExportFileStem: the 60-cut leaves a dash before the date: ${wrong.join("; ")}`);
  return held(`chatExport.ts toExportFileStem: ${TITLES.length} titles cut at 60 end on a letter, no '--' before ${D}`);
});
