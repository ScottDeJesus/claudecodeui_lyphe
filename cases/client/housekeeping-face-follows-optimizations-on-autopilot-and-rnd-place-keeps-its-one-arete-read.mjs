// protects: src/shared/constants.ts, src/shared/context/PlaceStripContext.tsx, src/modules/project-workspace/context/PlacesContext.tsx, src/modules/rnd/RndPlace.tsx, src/modules/rnd/RndFoot.tsx, src/modules/arete/HousekeepingStation.tsx, src/modules/i18n/locales/en/common.json
// writes: none
//
// THE HOUSEKEEPING FACE STANDS ON AUTOPILOT'S STRIP AND THE PLACE STILL READS ARETE ONCE (housekeeping-tab, phase 7, seam J).
// PLACE_GROUPS.autopilot.faces holds { id: 'housekeeping', tab: 'rnd', sub: 'housekeeping' } right after arete (Optimizations);
// rndFace takes housekeeping in PlaceStripContext and PlacesContext, whose remembered face takes it too; RndPlace makes its one
// useArete() read (Arete's), puts no housekeeping count or attention on the strip, keeps housekeeping as a remembered face and draws
// <HousekeepingStation /> inside Suspense on that face; HousekeepingStation runs its own useArete('housekeeping'); RndFoot's RndFace
// takes it and offers its tab; en common.json spells places.faces.housekeeping and rnd.faces.housekeeping. Files are read as text,
// comments left out; nothing is imported or run.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;

const codeOf = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

function read(rel) {
  try { return fs.readFileSync(path.join(ROOT, rel), "utf8"); } catch { return null; }
}

const CONSTANTS = "src/shared/constants.ts";
const STRIP = "src/shared/context/PlaceStripContext.tsx";
const PLACES = "src/modules/project-workspace/context/PlacesContext.tsx";
const PLACE = "src/modules/rnd/RndPlace.tsx";
const FOOT = "src/modules/rnd/RndFoot.tsx";
const STATION = "src/modules/arete/HousekeepingStation.tsx";
const EN = "src/modules/i18n/locales/en/common.json";
const Q = "['\"]";

runCase(async () => {
  const wrong = [];
  const code = {};
  for (const rel of [CONSTANTS, STRIP, PLACES, PLACE, FOOT, STATION]) {
    const text = read(rel);
    if (text === null) wrong.push(rel + " is not there");
    code[rel] = codeOf(text ?? "");
  }

  const group = /autopilot\s*:\s*\{[\s\S]*?faces\s*:\s*\[([\s\S]*?)\]/.exec(code[CONSTANTS]);
  const faces = group ? [...group[1].matchAll(/\{\s*id:\s*['"]([^'"]+)['"]\s*,\s*tab:\s*['"]([^'"]+)['"]\s*,\s*sub:\s*(null|['"][^'"]*['"])/g)].map((m) => ({ id: m[1], tab: m[2], sub: m[3].replace(/['"]/g, "") })) : [];
  const at = faces.findIndex((f) => f.id === "housekeeping");
  const arete = faces.findIndex((f) => f.id === "arete");
  if (at < 0) wrong.push("PLACE_GROUPS.autopilot.faces holds no housekeeping face (" + faces.map((f) => f.id).join(", ") + ")");
  else {
    if (arete < 0 || at !== arete + 1) wrong.push("the housekeeping face is not right after arete (" + faces.map((f) => f.id).join(", ") + ")");
    if (faces[at].tab !== "rnd" || faces[at].sub !== "housekeeping") wrong.push("the housekeeping face is tab " + faces[at].tab + ", sub " + faces[at].sub + ", not tab rnd, sub housekeeping");
  }

  const stripFace = /rndFace\s*:\s*([^;]+);/.exec(code[STRIP]);
  if (!stripFace || !/['"]housekeeping['"]/.test(stripFace[1])) wrong.push(STRIP + "'s rndFace does not take housekeeping");
  const from = code[PLACES].indexOf("[rndFace, setRndFace]");
  const slice = from < 0 ? "" : code[PLACES].slice(from, from + 600);
  const union = /useState<([^>]*)>/.exec(slice);
  if (!union || !/['"]housekeeping['"]/.test(union[1])) wrong.push(PLACES + "'s rndFace does not take housekeeping");
  if (!new RegExp("===\\s*" + Q + "housekeeping" + Q).test(slice)) wrong.push(PLACES + "'s remembered face does not take housekeeping");

  const place = code[PLACE];
  const reads = [...place.matchAll(/\buseArete\s*\(([^)]*)\)/g)];
  if (reads.length !== 1) wrong.push(PLACE + " makes " + reads.length + " useArete reads, not one");
  else if (reads[0][1].trim() !== "" && !new RegExp("^" + Q + "arete" + Q + "$").test(reads[0][1].trim())) wrong.push(PLACE + "'s one read is useArete(" + reads[0][1].trim() + "), not Arete's");
  if (/\bapi\.housekeeping\b/.test(place)) wrong.push(PLACE + " reads api.housekeeping itself");
  const counts = /counts=\{\{([\s\S]*?)\}\}/.exec(place);
  const attention = /attention=\{\{([\s\S]*?)\}\}/.exec(place);
  if ((counts && /housekeeping/.test(counts[1])) || (attention && /housekeeping/.test(attention[1]))) wrong.push(PLACE + " puts a housekeeping count or attention on the strip");
  if (!new RegExp("face\\s*===\\s*" + Q + "housekeeping" + Q).test(place)) wrong.push(PLACE + " draws nothing on the housekeeping face");
  if (!/<Suspense\b[^>]*>\s*<HousekeepingStation\b[^>]*\/>\s*<\/Suspense>/.test(place)) wrong.push(PLACE + " does not draw <HousekeepingStation /> inside Suspense");
  if (!new RegExp("kept\\s*===\\s*" + Q + "housekeeping" + Q).test(place)) wrong.push(PLACE + "'s remembered face does not take housekeeping");

  if (!new RegExp("\\buseArete\\s*\\(\\s*" + Q + "housekeeping" + Q + "\\s*\\)").test(code[STATION])) wrong.push(STATION + " does not run its own useArete('housekeeping')");

  const footFace = /type\s+RndFace\s*=\s*([^;]+);/.exec(code[FOOT]);
  if (!footFace || !/['"]housekeeping['"]/.test(footFace[1])) wrong.push(FOOT + "'s RndFace does not take housekeeping");
  if (!new RegExp("id:\\s*" + Q + "housekeeping" + Q).test(code[FOOT])) wrong.push(FOOT + " offers no housekeeping tab");

  let en = null;
  try { en = JSON.parse(read(EN) ?? ""); } catch { wrong.push(EN + " does not parse"); }
  if (en) {
    for (const [key, value] of [["places.faces.housekeeping", en.places?.faces?.housekeeping], ["rnd.faces.housekeeping", en.rnd?.faces?.housekeeping]]) {
      if (typeof value !== "string" || value.trim() === "") wrong.push(EN + " spells no " + key);
    }
  }

  if (wrong.length > 0) return broken([...new Set(wrong)].join("; "));
  return held("the housekeeping face stands right after arete (tab rnd, sub housekeeping); both rndFace unions and remembered faces take it; RndPlace makes its one useArete() read, puts no housekeeping count on the strip and draws HousekeepingStation inside Suspense, which runs useArete('housekeeping'); RndFoot offers it; both locale keys are spelled");
});
