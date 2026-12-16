// protects: src/modules/companion/CompanionMaterialSettings.tsx, src/modules/companion/hooks/useCompanionMaterial.ts
// writes: none
// solder-core phase 5 (the operator's ruling: Solder is not offered in the companion's material card): the Settings card offers
// Mercury, Tube, Wire and Plasma in that order, the one reader of the companionMaterial preference knows those four only, and a
// stored value it does not know (a 'solder' written by hand or by a later build) reads as Mercury. Source read from disk.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ROOT = REPO;
const CARD = "src/modules/companion/CompanionMaterialSettings.tsx";
const HOOK = "src/modules/companion/hooks/useCompanionMaterial.ts";
const FOUR = ["mercury", "tube", "wire", "plasma"];

await runCase(async () => {
  const card = fs.readFileSync(path.join(ROOT, CARD), "utf8");
  const hook = fs.readFileSync(path.join(ROOT, HOOK), "utf8");
  const wrong = [];
  const opts = card.match(/const options\b[\s\S]*?\n\s*\];/);
  if (!opts) return broken(`${CARD} declares no options list`);
  const offered = [...opts[0].matchAll(/\bvalue:\s*'(\w+)'/g)].map((m) => m[1]);
  if (offered.join() !== FOUR.join()) wrong.push(`the card offers ${offered.join(", ") || "nothing"}, not ${FOUR.join(", ")}`);
  const mats = hook.match(/const MATERIALS\b[^=]*=\s*\[([^\]]*)\]/);
  const known = mats ? [...mats[1].matchAll(/'(\w+)'/g)].map((m) => m[1]) : null;
  if (!known) wrong.push(`${HOOK} declares no MATERIALS list`);
  else if (known.join() !== FOUR.join()) wrong.push(`the preference's reader knows ${known.join(", ")}, not ${FOUR.join(", ")}`);
  if (!/MATERIALS\.includes\(stored\)\s*\?\s*stored\s*:\s*'mercury'/.test(hook)) wrong.push("the reader no longer answers mercury for a stored value it does not know");
  if (wrong.length) return broken(wrong.join("; "));
  return held(`the material card offers ${offered.join(", ")}; the reader knows those four, so a stored 'solder' reads as mercury`);
});