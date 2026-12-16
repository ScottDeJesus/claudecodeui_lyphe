// The station's chat panel marks a chat's latest reply with a span styled by replyMarkStyle(replyMaterialOf(model)) → for the
// solder material (a model served from this box) the style is border-color var(--solder), border-radius 3px and reading.css's
// radial point; for tube it is border-color var(--tube) alone, so the span's own rounded-full ring stands.
//
// ChatStageView cannot be rendered under node: the chat module's barrel reaches the i18n config, which calls Vite's
// import.meta.glob. So the case takes ChatStage.tsx's own SOLDER_MARK_STYLE, MARK_INK and replyMarkStyle as written,
// transpiles them with the repo's TypeScript and calls replyMarkStyle, and reads that the reply's span is styled through it.
// No server is asked; nothing is written.
//
// protects: src/modules/station/ChatStage.tsx
// writes: none

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = REPO;
const POINT = "radial-gradient(circle at 50% 50%, var(--solder) 0 2px, transparent 2.6px)";

runCase(async () => {
  const file = path.join(ROOT, "src/modules/station/ChatStage.tsx");
  if (!fs.existsSync(file)) return cannotRun("src/modules/station/ChatStage.tsx is not on disk");
  let ts;
  try {
    ts = createRequire(path.join(REPO, "package.json"))("typescript");
  } catch (error) {
    return cannotRun("the repo's typescript would not load: " + String(error.message || error).split("\n")[0]);
  }
  const source = fs.readFileSync(file, "utf8");
  const from = source.search(/\nconst (SOLDER_MARK_STYLE|MARK_INK) = /);
  const fnAt = source.indexOf("function replyMarkStyle(");
  if (from < 0 || fnAt < 0) return broken("ChatStage.tsx has no MARK_INK and replyMarkStyle to style its reply mark with");
  const fnEnd = source.indexOf("\n}\n", fnAt);
  const slice = source.slice(from, fnEnd + 2) + "\nreturn replyMarkStyle;";
  let replyMarkStyle;
  try {
    const js = ts.transpileModule(slice, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
    replyMarkStyle = new Function(js.replace(/^"use strict";\s*/, ""))();
  } catch (error) {
    return broken("ChatStage.tsx's mark style would not evaluate alone: " + String(error.message || error).split("\n")[0]);
  }
  const fails = [];
  if (!/style=\{replyMarkStyle\(replyMaterialOf\(/.test(source)) fails.push("the reply's span is no longer styled by replyMarkStyle(replyMaterialOf(…))");
  let s, t;
  try { s = replyMarkStyle("solder"); t = replyMarkStyle("tube"); } catch (error) { return broken("replyMarkStyle threw: " + String(error.message || error)); }
  s = s || {}; t = t || {};
  if (s.borderColor !== "var(--solder)") fails.push("solder's ring ink is " + s.borderColor);
  if (!(s.borderRadius === 3 || s.borderRadius === "3px")) fails.push("solder's corners are " + s.borderRadius + ", not 3px");
  if (String(s.background ?? s.backgroundImage) !== POINT) fails.push("solder's mark has no point: " + (s.background ?? s.backgroundImage));
  if (t.borderColor !== "var(--tube)") fails.push("tube's ring ink is " + t.borderColor);
  if ("borderRadius" in t || "background" in t || "backgroundImage" in t) fails.push("tube's mark lost its round ring: " + JSON.stringify(t));
  if (fails.length) return broken(fails.join(" | ").slice(0, 380));
  return held("solder's reply mark on the station is border var(--solder), 3px corners and reading.css's point; tube's is its ink alone on the round ring");
});