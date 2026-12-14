// protects: src/modules/companion/CompanionSettingsForm.tsx, src/modules/app-switcher/AppDrawerRow.tsx, src/modules/app-switcher/AppDrawerDivider.tsx, src/modules/chat/hooks/useSlashCommands.ts, src/modules/chat/hooks/useFileMentions.tsx, src/modules/chat/tools/InteractiveRenderers/QuestionTextField.tsx, src/modules/settings/tabs/voice-settings/sections/VocabularyEntryRow.tsx, src/modules/settings/tabs/voice-settings/sections/GeminiNameField.tsx, src/modules/settings/tabs/agents-settings/sections/content/RunnerGeminiBudgetRow.tsx, src/modules/settings/tabs/agents-settings/sections/content/RunnerBugHuntersSetting.tsx, src/modules/settings/tabs/agents-settings/sections/content/PermissionsContent.tsx, src
// writes: none
// Starting from any text field in src/ whose keydown handler acts on Enter (CompanionSettingsForm's name, operatorName and deliveryNote inputs, the app drawer's description and divider fields, the slash and @-file menus, the question card's Other field, the voice vocabulary and Gemini name fields, the runner budget, bug-hunter and permissions fields, and every other one) -> an Enter arrives that confirms an IME composition (nativeEvent.isComposing true) -> the function comparing key to 'Enter' checks isComposing first, so that Enter saves, picks or submits nothing.

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { runCase, held, broken, cannotRun } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const NAMED = ["src/modules/companion/CompanionSettingsForm.tsx","src/modules/app-switcher/AppDrawerRow.tsx","src/modules/app-switcher/AppDrawerDivider.tsx","src/modules/chat/hooks/useSlashCommands.ts","src/modules/chat/hooks/useFileMentions.tsx","src/modules/chat/tools/InteractiveRenderers/QuestionTextField.tsx","src/modules/settings/tabs/voice-settings/sections/VocabularyEntryRow.tsx","src/modules/settings/tabs/voice-settings/sections/GeminiNameField.tsx","src/modules/settings/tabs/agents-settings/sections/content/RunnerGeminiBudgetRow.tsx","src/modules/settings/tabs/agents-settings/sections/content/RunnerBugHuntersSetting.tsx","src/modules/settings/tabs/agents-settings/sections/content/PermissionsContent.tsx"];
// A tag that renders a typed text field: the DOM's own, or the kit's Input / Textarea / *TextField.
const TEXT_TAG = /^(input|textarea)$|Input$|Textarea$|TextArea$|TextField$/;
const TEXT_EVENT = /HTML(Input|TextArea)Element/;
const FN_KINDS = new Set(["ArrowFunction", "FunctionExpression", "FunctionDeclaration", "MethodDeclaration"]);

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) out.push(full);
  }
  return out;
}

runCase(async () => {
  let ts;
  try { ts = createRequire(path.join(ROOT, "package.json"))("typescript"); }
  catch (error) { return cannotRun(`the repo's typescript would not load: ${error.message}`); }
  const K = ts.SyntaxKind;
  const isEnter = (n) => n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && n.text === "Enter";
  const isKey = (n) => n && ts.isPropertyAccessExpression(n) && n.name.text === "key";
  let enterSeen = 0;
  const bad = new Map(); // rel -> [line]
  for (const file of walk(path.join(ROOT, "src"), [])) {
    const text = fs.readFileSync(file, "utf8");
    if (!text.includes("Enter")) continue;
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const hits = [];
    const visit = (n) => {
      if (ts.isBinaryExpression(n) && [K.EqualsEqualsEqualsToken, K.EqualsEqualsToken].includes(n.operatorToken.kind)
          && ((isKey(n.left) && isEnter(n.right)) || (isEnter(n.left) && isKey(n.right)))) hits.push(n);
      if (ts.isCaseClause(n) && isEnter(n.expression) && isKey(n.parent.parent.expression)) hits.push(n);
      ts.forEachChild(n, visit);
    };
    visit(sf);
    for (const hit of hits) {
      enterSeen += 1;
      let fn = hit.parent;
      while (fn && !FN_KINDS.has(K[fn.kind])) fn = fn.parent;
      if (!fn) continue;
      const param = fn.parameters?.[0];
      let onText = Boolean(param?.type && TEXT_EVENT.test(param.type.getText(sf)));
      const attr = fn.parent && ts.isJsxExpression(fn.parent) && fn.parent.parent && ts.isJsxAttribute(fn.parent.parent) ? fn.parent.parent : null;
      if (attr && /^onKey/.test(attr.name.getText(sf))) {
        const element = attr.parent.parent; // JsxAttributes -> JsxOpeningElement | JsxSelfClosingElement
        if (element && TEXT_TAG.test(element.tagName.getText(sf))) onText = true;
      }
      if (!onText) continue;
      const body = fn.getText(sf);
      if (/isComposing|\b229\b/.test(body)) continue;
      const rel = path.relative(ROOT, file);
      const line = sf.getLineAndCharacterOfPosition(hit.getStart(sf)).line + 1;
      bad.set(rel, [...(bad.get(rel) ?? []), line]);
    }
  }
  if (enterSeen === 0) return cannotRun("the scan found no key === 'Enter' anywhere in src — the scanner, not the code, is wrong");
  if (!bad.size) return held(`every Enter handler on a text field in src checks isComposing (${enterSeen} Enter comparisons read)`);
  // The whole list goes to stderr; the verdict line, which the kit cuts near 400 characters, names each
  // diagnosed file by its short name and lines, and the rest of src as one count.
  const order = [...bad.keys()].sort((a, b) => (NAMED.includes(a) ? 0 : 1) - (NAMED.includes(b) ? 0 : 1) || a.localeCompare(b));
  for (const rel of order) console.error(`unguarded Enter: ${rel}:${bad.get(rel).join(",")}`);
  const short = (rel) => path.basename(rel).replace(/\.tsx?$/, "");
  const named = order.filter((rel) => NAMED.includes(rel)).map((rel) => `${short(rel)}:${bad.get(rel).join(",")}`);
  const rest = order.filter((rel) => !NAMED.includes(rel));
  const restCount = rest.reduce((s, rel) => s + bad.get(rel).length, 0);
  const tail = rest.length ? `; src: ${restCount} more in ${rest.length} files` : "";
  return broken(`IME Enter unguarded: ${named.join(" ")}${tail}`);
});