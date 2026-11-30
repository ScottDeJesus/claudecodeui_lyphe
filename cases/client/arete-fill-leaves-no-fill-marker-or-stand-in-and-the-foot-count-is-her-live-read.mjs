// protects: src/modules/arete/, src/modules/rnd/RndPlace.tsx
// writes: none
// THE FILL LEAVES NO SCAFFOLD (arete-station, phase 8): Iris's station drew from areteFake.ts behind FILL: markers; the fill wires
// every marker to the live read and deletes the stand-in with the last marker. The R&D foot's count of Arete's open suggestions is
// her live picture's: suggestedOf over the place's one useArete read, never the scaffold's literal. A reading of the source as it stands.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;

const codeOf = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

function read(rel) {
  try { return fs.readFileSync(path.join(ROOT, rel), "utf8"); } catch { return null; }
}

function sourcesUnder(rel, found = []) {
  let entries = [];
  try { entries = fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true }); } catch { return found; }
  for (const entry of entries) {
    const r = rel + "/" + entry.name;
    if (entry.isDirectory()) sourcesUnder(r, found);
    else if (/\.(ts|tsx)$/.test(entry.name)) found.push(r);
  }
  return found;
}

const PLACE = "src/modules/rnd/RndPlace.tsx";
const SUGG = "src/modules/arete/areteSuggested.ts";

runCase(async () => {
  const files = sourcesUnder("src/modules/arete");
  if (files.length === 0) return broken("src/modules/arete holds no .ts or .tsx file");
  const wrong = [];
  for (const rel of [...files, PLACE]) {
    const text = read(rel);
    if (text === null) { wrong.push(rel + " is not there"); continue; }
    if (/\bFILL:/.test(text)) wrong.push(rel + " still holds a FILL: marker");
    if (/\b(fakeRead|fakeWrites|FAKE_LAUNCH|fakeProposalOf)\b|areteFake|['"]arete\.fake['"]/.test(codeOf(text))) wrong.push(rel + " still reaches the scaffold's stand-in");
  }
  if (read("src/modules/arete/areteFake.ts") !== null) wrong.push("src/modules/arete/areteFake.ts is still there");
  const place = codeOf(read(PLACE) ?? "");
  if (!/\buseArete\s*\(\s*\)/.test(place)) wrong.push(PLACE + " does not hold her live read (useArete)");
  if (!/\bsuggestedOf\s*\(\s*\w+\.read\s*\)/.test(place)) wrong.push(PLACE + " does not take the foot's count from suggestedOf over the live read");
  if (/\bopen\s*:\s*\d/.test(place)) wrong.push(PLACE + " hands the foot a literal count");
  if (read("src/modules/arete/hooks/useAreteSuggested.ts") !== null) wrong.push("src/modules/arete/hooks/useAreteSuggested.ts still runs a second read");
  const sugg = read(SUGG);
  if (sugg === null) wrong.push(SUGG + " is not there");
  else if (!/\bsuggestions\b/.test(codeOf(sugg))) wrong.push(SUGG + " does not count her picture's suggestions");
  if (wrong.length > 0) return broken([...new Set(wrong)].join("; "));
  return held(files.length + " station files and RndPlace hold no FILL: marker and no stand-in; the foot's count is suggestedOf over the place's one live read of her suggestions");
});
