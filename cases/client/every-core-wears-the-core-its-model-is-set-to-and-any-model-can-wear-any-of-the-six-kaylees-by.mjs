// protects: src/shared/hooks/useCoreMaterials.ts, src/shared/modelLabels.ts, src/shared/constants.ts, src/shared/types.ts, src/modules/companion/CoreMaterialsSettings.tsx, src/modules/companion/CompanionFace.tsx, src/modules/companion/utils/astrolabeInstrument.ts, src/shared/ui/verve/tokens.css
// writes: none
//
// THEY ARE ALL CORES (2026-12-16, Scott). Two styles were made that day, Homemade (torn kraft paper and masking tape round a lamp that
// shows through pricked holes) and Pixel (an 8-bit sprite), and at first only Kaylee's core could wear them: Kaylee's material was a
// setting of its own, and a chat's core took its material from a fixed table of models. Scott: why is Kaylee's core different from the
// others? Kaylee's core is Fable, same animations; any model should be able to switch cores. Now one table says which of the six each
// model's cores wear (Fable, Opus, Sonnet, Haiku, every other model), set on the Cores card on the Appearance tab, and every core reads
// it through one hook: a chat's, its reply marks, a helper's, an agent's at work, a chat on the station's panel, and Kaylee's, by the
// model Kaylee runs on. No core keeps a table of its own. The Analytics charts keep the default coding (their colours were chosen
// against one another). Files are read as text, comments left out; nothing is imported or run.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const codeOf = (text) => text.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const read = (rel) => { try { return codeOf(fs.readFileSync(path.join(ROOT, rel), "utf8")); } catch { return ""; } };
const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]));

runCase(async () => {
  const wrong = [];

  // One table, one hook, any material for any family.
  if (!/export type CompanionMaterial = 'mercury' \| 'tube' \| 'wire' \| 'plasma' \| 'homemade' \| 'pixel';/.test(read("src/shared/types.ts"))) wrong.push("CompanionMaterial is not the six");
  if (!/export type CoreMaterials = Record<CoreModel, CompanionMaterial>;/.test(read("src/shared/types.ts"))) wrong.push("CoreMaterials does not let any family wear any material");
  if (!/export const DEFAULT_CORE_MATERIALS: CoreMaterials = \{ fable: 'mercury', opus: 'tube', sonnet: 'plasma', haiku: 'wire', other: 'mercury' \};/.test(read("src/shared/constants.ts"))) wrong.push("the default table moved");
  const hook = read("src/shared/hooks/useCoreMaterials.ts");
  if (!/readUserPreference<unknown>\('coreMaterials', null\)/.test(hook) || !/writeUserPreference\('coreMaterials',/.test(hook)) wrong.push("useCoreMaterials does not read and write the coreMaterials preference");
  if (!/modelMaterialOf\(model, materials\)/.test(hook)) wrong.push("useCoreMaterials's materialOf does not read the reader's table");
  if (!/return materials\[modelFamilyOf\(model\)\];/.test(read("src/shared/modelLabels.ts"))) wrong.push("modelMaterialOf does not read the table it is given");

  // Every core reads the hook; none reads the default table by itself (only the Analytics charts may).
  const readers = {
    "src/modules/chat/composer/ChatCore.tsx": "a chat's core",
    "src/modules/chat/transcript/MessageComponent.tsx": "a reply's mark",
    "src/modules/chat/transcript/WorkFold.tsx": "a run's mark",
    "src/modules/chat/transcript/PinnedSubagents.tsx": "a helper's dot",
    "src/modules/chat/transcript/SubagentCore.tsx": "a helper's card core",
    "src/modules/at-work/AtWorkFloor.tsx": "an agent at work",
    "src/modules/at-work/AtWorkList.tsx": "an agent's row at work",
    "src/modules/at-work/AtWorkBench.tsx": "an agent on the bench",
    "src/modules/station/ChatStage.tsx": "a chat on the station's panel",
    "src/modules/sidebar/board/SessionsBoard.tsx": "a tile's dots",
    "src/modules/sidebar/board/SessionsHalo.tsx": "a slot's beads",
    "src/modules/companion/CompanionFace.tsx": "Kaylee's core",
  };
  for (const [rel, what] of Object.entries(readers)) if (!read(rel).includes("useCoreMaterials()")) wrong.push(`${what} (${rel}) does not read useCoreMaterials`);
  for (const rel of walk("src").filter((file) => /\.(ts|tsx)$/.test(file))) {
    if (rel.startsWith("src/modules/analytics/") || rel === "src/shared/modelLabels.ts" || rel === "src/shared/hooks/useCoreMaterials.ts") continue;
    if (/\bmodelMaterialOf\(/.test(read(rel))) wrong.push(`${rel} reads the default table, not the reader's`);
  }
  if (!/materialOf\(picture\?\.settings\.model \?\? 'fable'\)/.test(read("src/modules/companion/CompanionFace.tsx"))) wrong.push("Kaylee's core does not wear the core of Kaylee's model");
  for (const gone of ["src/modules/companion/hooks/useCompanionMaterial.ts", "src/modules/companion/CompanionMaterialSettings.tsx", "src/modules/chat/transcript/replyMark.ts"]) if (exists(gone)) wrong.push(`${gone} is back: Kaylee's own material or a chat's own table`);
  if (/companionMaterial/.test(read("src/shared/userSettings.ts"))) wrong.push("the companion's own material preference is back");

  // The Cores card: a row for each family, a switch of the six, on the Appearance tab.
  const card = read("src/modules/companion/CoreMaterialsSettings.tsx");
  if (!/CORE_MODELS\.map\(\(family\) =>/.test(card) || !/COMPANION_MATERIALS\.map\(\(material\) =>/.test(card) || !/setMaterial\(family, material\)/.test(card)) wrong.push("the Cores card does not offer the six to every family");
  if (!/<CoreMaterialsSettings \/>/.test(read("src/modules/settings/tabs/AppearanceSettingsTab.tsx"))) wrong.push("the Appearance tab does not draw the Cores card");

  // The instrument draws all six, and both themes colour the two newest.
  const instrument = fs.readFileSync(path.join(ROOT, "src/modules/companion/utils/astrolabeInstrument.ts"), "utf8");
  for (const need of ["const MATERIALS: readonly CompanionMaterial[] = ['mercury', 'tube', 'wire', 'plasma', 'homemade', 'pixel'];", "uniform vec4 uW, uW2;", "vec3 shHomemade(", "vec3 shPixel("]) if (!instrument.includes(need)) wrong.push(`the instrument lacks ${need}`);
  const tokens = read("src/shared/ui/verve/tokens.css");
  const day = tokens.slice(0, tokens.indexOf(".dark {"));
  const night = tokens.slice(tokens.indexOf(".dark {"));
  for (const [theme, text] of [["day", day], ["night", night]]) for (const material of ["homemade", "pixel"]) for (const name of ["", "-signal-a", "-signal-b", "-signal-loop", "-signal-halo"]) if (!new RegExp(`--${material}${name}:#[0-9a-f]{6};`).test(text)) wrong.push(`the ${theme} theme has no --${material}${name}`);
  // A chat's rings, a helper's dot and a reply's mark have a colour for each.
  for (const [rel, rule] of [["src/modules/chat/composer/chatLine.css", "data-chat-core-material"], ["src/modules/chat/composer/chatLine.css", "core-helper[data-material"], ["src/modules/chat/transcript/reading.css", "data-reply-mark"]]) {
    for (const material of ["homemade", "pixel"]) if (!read(rel).includes(`${rule}='${material}']`)) wrong.push(`${rel} has no ${rule} for ${material}`);
  }

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("one table says which of the six each model's cores wear, set on the Appearance tab's Cores card; a chat's core, its marks, its helpers, the agents at work, the station's panel and Kaylee's core (by Kaylee's model) all read it, and none keeps a table of its own");
});
