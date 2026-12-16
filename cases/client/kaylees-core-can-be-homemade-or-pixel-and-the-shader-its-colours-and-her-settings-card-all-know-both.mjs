// protects: src/modules/companion/utils/astrolabeInstrument.ts, src/shared/ui/verve/tokens.css, src/modules/companion/CompanionMaterialSettings.tsx, src/modules/companion/hooks/useCompanionMaterial.ts, src/shared/types.ts, src/shared/modelLabels.ts
// writes: none
//
// TWO MORE CORE STYLES, ONE OF THEM HOMEMADE (2026-12-16, Scott: create a couple more different core styles, including one homemade
// DIY version). Kaylee's core can be drawn in Homemade (torn kraft paper and masking tape round a lamp that shows through pricked
// holes) and Pixel (an 8-bit sprite: big pixels, three tones and an outline) beside Mercury, Tube, Wire and Plasma. A material is
// known in five places, and one that a place lacks fails quietly: the type, the preference's reader (a value it does not list reads
// as Mercury), the Settings card's switch, the shader (its weight slot and its shading) and the tokens of both themes (a missing
// colour reads as the fallback). No model maps to either: a chat's core still says which model answers.
// Files are read as text, comments left out; nothing is imported or run.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const codeOf = (text) => text.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");
const read = (rel, keepComments = false) => { try { const text = fs.readFileSync(path.join(ROOT, rel), "utf8"); return keepComments ? text : codeOf(text); } catch { return ""; } };

runCase(async () => {
  const wrong = [];

  if (!/export type CompanionMaterial = 'mercury' \| 'tube' \| 'wire' \| 'plasma' \| 'homemade' \| 'pixel';/.test(read("src/shared/types.ts"))) wrong.push("CompanionMaterial does not name homemade and pixel");
  if (!/const MATERIALS: readonly CompanionMaterial\[\] = \['mercury', 'tube', 'wire', 'plasma', 'homemade', 'pixel'\];/.test(read("src/modules/companion/hooks/useCompanionMaterial.ts"))) wrong.push("useCompanionMaterial reads homemade or pixel as Mercury");
  const card = read("src/modules/companion/CompanionMaterialSettings.tsx");
  for (const material of ["homemade", "pixel"]) if (!card.includes(`value: '${material}'`)) wrong.push(`the Settings card offers no ${material}`);

  // The instrument: the weight slots in order, the shader's second weights, a shading for each and the outline and grid Pixel draws in main.
  const instrument = fs.existsSync(path.join(ROOT, "src/modules/companion/utils/astrolabeInstrument.ts")) ? fs.readFileSync(path.join(ROOT, "src/modules/companion/utils/astrolabeInstrument.ts"), "utf8") : "";
  if (!/const MATERIALS: readonly CompanionMaterial\[\] = \['mercury', 'tube', 'wire', 'plasma', 'homemade', 'pixel'\];/.test(instrument)) wrong.push("the instrument's weight slots are not mercury, tube, wire, plasma, homemade, pixel");
  for (const need of ["uniform vec4 uW, uW2;", "vec3 shHomemade(", "vec3 shPixel(", "if (uW2.x > 0.002) c += uW2.x * shHomemade(", "if (uW2.y > 0.002) c += uW2.y * shPixel(", "float pixel = step(0.5, uW2.y);", "'uW2'", "uW2: [materialWeights[4], materialWeights[5], 0, 0]"]) {
    if (!instrument.includes(need)) wrong.push(`the instrument lacks ${need}`);
  }

  // The colours, by day (:root) and by night (.dark): the mark and the four signals of each.
  const tokens = read("src/shared/ui/verve/tokens.css");
  const night = tokens.slice(tokens.indexOf(".dark {"));
  const day = tokens.slice(0, tokens.indexOf(".dark {"));
  for (const [theme, text] of [["day", day], ["night", night]]) {
    for (const material of ["homemade", "pixel"]) {
      for (const name of ["", "-signal-a", "-signal-b", "-signal-loop", "-signal-halo"]) {
        if (!new RegExp(`--${material}${name}:#[0-9a-f]{6};`).test(text)) wrong.push(`the ${theme} theme has no --${material}${name}`);
      }
    }
  }

  // Chosen only: no model's name gives either.
  const models = read("src/shared/modelLabels.ts");
  const mapper = models.slice(models.indexOf("export function modelMaterialOf"), models.indexOf("}", models.indexOf("export function modelMaterialOf")));
  if (/'homemade'|'pixel'/.test(mapper)) wrong.push("a model maps to homemade or pixel");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("Kaylee's core can be Homemade or Pixel: the type, her preference's reader, her Settings card, the shader (a weight slot and a shading each) and both themes' colours know both, and no model maps to either");
});
