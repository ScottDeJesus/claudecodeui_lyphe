// protects: src/shared/constants.ts, src/shared/context/PlaceStripContext.tsx, src/modules/project-workspace/context/PlacesContext.tsx, src/modules/rnd/RndPlace.tsx, src/modules/project-workspace/WorkspaceMain.tsx, src/modules/at-work/, src/modules/i18n/locales/en/common.json
// writes: none
//
// AT WORK IS AUTOPILOT'S FIRST FACE (2026-12-03). PLACE_GROUPS.autopilot.faces opens with { id: 'atwork', tab: 'rnd', sub: 'atwork' };
// rndFace takes atwork in PlaceStripContext and PlacesContext, whose remembered face takes it too; PlacesContext places no core of
// Kaylee's on the rail while At work stands (its floor draws Kaylee among the agents: one companion a page); RndPlace takes an
// `atWork` node and draws it inside Suspense on that face; WorkspaceMain hands it <AtWorkPanel /> from the at-work barrel inside
// <CoreDrawingProvider value={drawChatCore}>, so each chat's core is the chat's own instrument. The at-work barrel exports AtWorkPanel
// alone. The module asks the server nothing but its three reads (api.kanban.dashboard for today's fixes, api.settings.cpuLoad and
// api.settings.cpuLimit for the bench): every agent on it is read from what the app already holds. Every literal word it asks
// (t('atWork.…'), and atWork.places.<place> for each of AT_WORK_PLACES) resolves in en common.json, a counted one by its _one and
// _other, and places.faces.atwork is spelled. Files are read as text, comments left out; nothing is imported or run.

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
const MAIN = "src/modules/project-workspace/WorkspaceMain.tsx";
const MODULE = "src/modules/at-work";
const BARREL = MODULE + "/index.ts";
const EN = "src/modules/i18n/locales/en/common.json";
const Q = "['\"]";
const READS = new Set(["api.kanban.dashboard", "api.settings.cpuLoad", "api.settings.cpuLimit"]);

/** Every .ts and .tsx file under a folder, by its path from the repo's root. */
function filesUnder(rel) {
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const next = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(next);
      else if (/\.tsx?$/.test(entry.name)) out.push(next);
    }
  };
  try { walk(rel); } catch { return null; }
  return out.sort();
}

/** A dotted key's value in the locale, or undefined. */
function lookup(tree, key) {
  return key.split(".").reduce((node, part) => (node && typeof node === "object" ? node[part] : undefined), tree);
}

runCase(async () => {
  const wrong = [];
  const code = {};
  for (const rel of [CONSTANTS, STRIP, PLACES, PLACE, MAIN, BARREL]) {
    const text = read(rel);
    if (text === null) wrong.push(rel + " is not there");
    code[rel] = codeOf(text ?? "");
  }

  // The face, first on Autopilot's strip.
  const group = /autopilot\s*:\s*\{[\s\S]*?faces\s*:\s*\[([\s\S]*?)\]/.exec(code[CONSTANTS]);
  const faces = group ? [...group[1].matchAll(/\{\s*id:\s*['"]([^'"]+)['"]\s*,\s*tab:\s*['"]([^'"]+)['"]\s*,\s*sub:\s*(null|['"][^'"]*['"])/g)].map((m) => ({ id: m[1], tab: m[2], sub: m[3].replace(/['"]/g, "") })) : [];
  if (faces.length === 0) wrong.push("PLACE_GROUPS.autopilot.faces could not be read");
  else if (faces[0].id !== "atwork" || faces[0].tab !== "rnd" || faces[0].sub !== "atwork") wrong.push("Autopilot's first face is " + JSON.stringify(faces[0]) + ", not { id: 'atwork', tab: 'rnd', sub: 'atwork' }");

  // The face's word on both unions and the remembered face.
  const stripFace = /rndFace\s*:\s*([^;]+);/.exec(code[STRIP]);
  if (!stripFace || !/['"]atwork['"]/.test(stripFace[1])) wrong.push(STRIP + "'s rndFace does not take atwork");
  const from = code[PLACES].indexOf("[rndFace, setRndFace]");
  const slice = from < 0 ? "" : code[PLACES].slice(from, from + 600);
  const union = /useState<([^>]*)>/.exec(slice);
  if (!union || !/['"]atwork['"]/.test(union[1])) wrong.push(PLACES + "'s rndFace does not take atwork");
  if (!new RegExp("===\\s*" + Q + "atwork" + Q).test(slice)) wrong.push(PLACES + "'s remembered face does not take atwork");
  // One companion a page: the rail's core stands down while At work stands.
  const placed = /const\s+corePlaced\s*=\s*([^;]+);/.exec(code[PLACES]);
  if (!placed || !new RegExp("standingFaceId\\s*!==\\s*" + Q + "atwork" + Q).test(placed[1])) wrong.push(PLACES + "'s corePlaced does not stand the rail's core down on At work");

  // The R&D place draws the node it is handed, inside Suspense.
  const place = code[PLACE];
  if (!/\batWork\s*\??\s*:\s*ReactNode\b/.test(place)) wrong.push(PLACE + " takes no atWork node");
  if (!new RegExp("face\\s*===\\s*" + Q + "atwork" + Q + "\\s*\\?\\s*\\(\\s*<Suspense\\b[^>]*>\\s*\\{\\s*atWork\\s*\\}\\s*<\\/Suspense>").test(place)) wrong.push(PLACE + " does not draw {atWork} inside Suspense on the atwork face");

  // The workspace hands the panel in, inside the chat core's drawing.
  const main = code[MAIN];
  if (!/import\s*\{\s*AtWorkPanel\s*\}\s*from\s*['"]@\/modules\/at-work['"]/.test(main)) wrong.push(MAIN + " does not import AtWorkPanel from the at-work barrel");
  if (!/atWork=\{\s*<CoreDrawingProvider\s+value=\{\s*drawChatCore\s*\}\s*>\s*<AtWorkPanel\s*\/>\s*<\/CoreDrawingProvider>\s*\}/.test(main)) wrong.push(MAIN + " does not hand RndTab atWork={<CoreDrawingProvider value={drawChatCore}><AtWorkPanel /></CoreDrawingProvider>}");

  // The barrel: AtWorkPanel alone.
  const exported = [...code[BARREL].matchAll(/export\s+(?:const|function|type|\{)\s*([^\s=({]+)/g)].map((m) => m[1]);
  if (exported.join(",") !== "AtWorkPanel") wrong.push(BARREL + " exports " + (exported.join(", ") || "nothing") + ", not AtWorkPanel alone");

  // The module's reads, and its words.
  const files = filesUnder(MODULE);
  if (files === null || files.length === 0) wrong.push(MODULE + " holds no files");
  const asked = new Map();
  for (const rel of files ?? []) {
    const text = codeOf(read(rel) ?? "");
    if (/\bfetch\s*\(|\bXMLHttpRequest\b|\bnew\s+WebSocket\b/.test(text)) wrong.push(rel + " makes a request of its own");
    for (const m of text.matchAll(/\bapi\.[A-Za-z]+\.[A-Za-z]+/g)) if (!READS.has(m[0])) wrong.push(rel + " asks " + m[0] + ", which is none of At work's three reads");
    // A word's options, its strings left out (a default's {{count}} is no count given): counted where a count is handed.
    for (const m of text.matchAll(/\bt\(\s*(['"])(atWork\.[A-Za-z0-9_.]+)\1([^)]*)\)/g)) {
      const counted = /\bcount\b/.test(m[3].replace(/'[^']*'|"[^"]*"|`[^`]*`/g, ""));
      asked.set(m[2], (asked.get(m[2]) ?? false) || counted);
    }
  }
  const placesList = /AT_WORK_PLACES\s*:[^=]*=\s*\[([^\]]*)\]/.exec(code[CONSTANTS]);
  const atWorkPlaces = placesList ? [...placesList[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]) : [];
  if (atWorkPlaces.length === 0) wrong.push(CONSTANTS + "'s AT_WORK_PLACES could not be read");
  for (const each of atWorkPlaces) if (!asked.has("atWork.places." + each)) asked.set("atWork.places." + each, false);

  let en = null;
  try { en = JSON.parse(read(EN) ?? ""); } catch { wrong.push(EN + " does not parse"); }
  if (en) {
    if (typeof lookup(en, "places.faces.atwork") !== "string") wrong.push(EN + " spells no places.faces.atwork");
    for (const [key, counted] of asked) {
      const spelled = (k) => typeof lookup(en, k) === "string" && lookup(en, k).trim() !== "";
      const ok = counted ? (spelled(key + "_one") && spelled(key + "_other")) || spelled(key) : spelled(key);
      if (!ok) wrong.push(EN + " spells no " + key + (counted ? " (nor its _one and _other)" : ""));
    }
  }

  if (wrong.length > 0) return broken([...new Set(wrong)].join("; "));
  return held("At work is Autopilot's first face (tab rnd, sub atwork); both rndFace unions and the remembered face take it; the rail's core stands down on it; RndPlace draws the atWork node inside Suspense; WorkspaceMain hands it AtWorkPanel inside the chat core's drawing; the barrel exports AtWorkPanel alone; " + (files ?? []).length + " module files ask only its three reads; " + asked.size + " words resolve in en common.json");
});
