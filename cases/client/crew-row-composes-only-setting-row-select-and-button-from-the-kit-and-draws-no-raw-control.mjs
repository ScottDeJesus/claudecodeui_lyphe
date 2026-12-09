// protects: src/modules/settings/tabs/agents-settings/sections/content/RunnerCrewRow.tsx
// writes: none
//
// The "Who picks the crew" row is composed in Astrolabe from the pieces the CPU limit row is made of (modular-pipelines--settings-row,
// phase 1): its one @/shared/ui import names exactly Button, Select and SettingRow, it reaches into no kit subpath, and it draws no raw
// select/button/input/option/textarea, no inline style, no hex colour and declares no component besides its own default export.
// The file is read as text, comments left out; nothing is imported or run.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIR = "src/modules/settings/tabs/agents-settings/sections/content/";
const ROW = path.join(REPO, DIR + "RunnerCrewRow.tsx");
const code = (text) =>
  text.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const KIT = ["Button", "Select", "SettingRow"];

runCase(async () => {
  let text;
  try {
    text = code(await readFile(ROW, "utf8"));
  } catch {
    return broken(DIR + "RunnerCrewRow.tsx is not on disk");
  }
  const wrong = [];
  const imports = [...text.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]@\/shared\/ui['"]/g)];
  const names = imports.flatMap((m) => m[1].split(",").map((s) => s.trim()).filter(Boolean)).sort();
  if (names.join(",") !== KIT.join(",")) wrong.push("the @/shared/ui import names [" + names.join(", ") + "], not exactly " + KIT.join(", "));
  if (/from\s*['"]@\/shared\/ui\//.test(text)) wrong.push("it imports from a @/shared/ui/ subpath");
  const raw = text.match(/<(select|button|input|option|textarea)\b/);
  if (raw) wrong.push("it draws a raw <" + raw[1] + ">");
  if (/\bstyle=\{/.test(text)) wrong.push("it sets an inline style");
  const hex = text.match(/['"\s(]#[0-9a-fA-F]{3,8}\b/);
  if (hex) wrong.push("it names a hex colour " + hex[0].trim());
  const own = [...text.matchAll(/(?:function|const|class)\s+([A-Z]\w*)/g)].map((m) => m[1])
    .filter((n) => n !== "RunnerCrewRow" && !/^[A-Z0-9_]+$/.test(n));
  if (own.length > 0) wrong.push("it declares a component of its own: " + own.join(", "));
  if (!/export\s+default\s+function\s+RunnerCrewRow\b/.test(text)) wrong.push("its default export is not the function RunnerCrewRow");
  for (const piece of KIT) if (!new RegExp("<" + piece + "\\b").test(text)) wrong.push("it does not draw <" + piece + ">");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("RunnerCrewRow.tsx draws only Button, Select and SettingRow from @/shared/ui, no raw control, style, colour or own component");
});
