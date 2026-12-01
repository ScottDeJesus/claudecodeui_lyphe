// protects: src/modules/arete/, src/modules/rnd/RndPlace.tsx
// writes: none
// A MARKER AND ITS STAND-IN LEAVE TOGETHER. Arete's station was filled (arete-station, phase 8): areteFake.ts is gone, and the R&D
// foot's count of her open suggestions is her live picture's, suggestedOf over the place's one useArete read, never a literal.
// The same station draws her Housekeeping line (housekeeping-tab). While that line's scaffold stands, housekeepingFake.ts is its
// one stand-in, reached only from AreteStation.tsx and HousekeepingStation.tsx, and those two hold its FILL: markers. Once the
// stand-in is gone, no FILL: marker is left anywhere. A reading of the source as it stands.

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
const STAND_IN = "src/modules/arete/housekeepingFake.ts";
const FACE = "src/modules/arete/HousekeepingStation.tsx";
const SCAFFOLDED = ["src/modules/arete/AreteStation.tsx", FACE];

runCase(async () => {
  const files = sourcesUnder("src/modules/arete");
  if (files.length === 0) return broken("src/modules/arete holds no .ts or .tsx file");
  const standIn = read(STAND_IN) !== null;
  const wrong = [];
  const marked = [];
  for (const rel of [...files, PLACE]) {
    const text = read(rel);
    if (text === null) { wrong.push(rel + " is not there"); continue; }
    const code = codeOf(text);
    if (/\bFILL:/.test(text)) {
      marked.push(rel);
      if (!standIn) wrong.push(rel + " still holds a FILL: marker");
      else if (!SCAFFOLDED.includes(rel)) wrong.push(rel + " holds a FILL: marker outside the housekeeping scaffold");
    }
    if (/\b(fakeRead|fakeWrites|FAKE_LAUNCH|fakeProposalOf)\b|areteFake|['"]arete\.fake['"]/.test(code)) wrong.push(rel + " still reaches the scaffold's stand-in");
    if (rel !== STAND_IN && !SCAFFOLDED.includes(rel) && /housekeepingFake|HOUSEKEEPING_FAKE/.test(code)) wrong.push(rel + " reaches the housekeeping stand-in");
  }
  if (read("src/modules/arete/areteFake.ts") !== null) wrong.push("src/modules/arete/areteFake.ts is still there");
  if (standIn && !marked.includes(FACE)) wrong.push(STAND_IN + " is still there and " + FACE + " holds no FILL: marker");
  const place = codeOf(read(PLACE) ?? "");
  if (!/\buseArete\s*\(\s*\)/.test(place)) wrong.push(PLACE + " does not hold her live read (useArete)");
  if (!/\bsuggestedOf\s*\(\s*\w+\.read\s*\)/.test(place)) wrong.push(PLACE + " does not take the foot's count from suggestedOf over the live read");
  if (/\bopen\s*:\s*\d/.test(place)) wrong.push(PLACE + " hands the foot a literal count");
  if (read("src/modules/arete/hooks/useAreteSuggested.ts") !== null) wrong.push("src/modules/arete/hooks/useAreteSuggested.ts still runs a second read");
  const sugg = read(SUGG);
  if (sugg === null) wrong.push(SUGG + " is not there");
  else if (!/\bsuggestions\b/.test(codeOf(sugg))) wrong.push(SUGG + " does not count her picture's suggestions");
  if (wrong.length > 0) return broken([...new Set(wrong)].join("; "));
  const markers = standIn ? "the housekeeping scaffold's FILL: markers only in " + marked.join(" and ") + ", beside its stand-in" : "no FILL: marker";
  return held(files.length + " station files and RndPlace hold " + markers + ", and no stand-in of Arete's own; the foot's count is suggestedOf over the place's one live read of her suggestions");
});
