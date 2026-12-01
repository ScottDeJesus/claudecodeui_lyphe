// protects: src/modules/arete/AreteStation.tsx, src/modules/arete/hooks/useAreteWrites.ts, src/modules/arete/hooks/useAreteLaunch.ts, src/shared/api.ts
// writes: none
// EVERY PRESS IS ONE CALL OF THE DOOR THAT OWNS IT (arete-station, phase 8, seam J): her verbs through api.arete (one dispatcher
// arete verb each), Work on its own through the kanban board's own PATCH, the scout's and judge's model and effort through the launch
// table (INV-5703), and Open Arete's board as Cerberus's is (useFixActions: selectBoard, then the kanban tab). A reading of the source
// as it stands, comments stripped; the order of selectBoard and the tab is read as the tab being handed to the board press. Her
// Housekeeping line (housekeeping-tab) presses the same verbs on api.housekeeping, the hook calling the line's own mount (api[line]),
// plus Bring back through api.housekeeping.restore, and its slots are arete.housekeeping and arete.housekeeping-judge.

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

const STATION = "src/modules/arete/AreteStation.tsx";
const LAUNCH = "src/modules/arete/hooks/useAreteLaunch.ts";

runCase(async () => {
  const files = sourcesUnder("src/modules/arete");
  if (files.length === 0) return broken("src/modules/arete holds no .ts or .tsx file");
  const all = files.map((rel) => codeOf(read(rel) ?? "")).join("\n");
  const wrong = [];
  // The line's mount bound once (const doors = api[line]) counts as api.arete on her Optimizations line.
  const bound = /\bconst\s+(\w+)\s*=\s*api\[\s*line\s*\]/.exec(all);
  const owner = bound === null ? "api\\.arete" : "(?:api\\.arete|\\b" + bound[1] + ")";
  for (const verb of ["go", "stop", "judge", "settings"]) if (!new RegExp(owner + "\\." + verb + "\\s*\\(").test(all)) wrong.push("no press calls api.arete." + verb + "() or the line's own mount");
  if (!/\bapi\.housekeeping\.restore\s*\(/.test(all)) wrong.push("Bring back does not call api.housekeeping.restore()");
  if (!/\.settings\s*\([\s\S]{0,160}?\bprojects\b/.test(all)) wrong.push("no press hands api.arete settings a projects order");
  if (!/\bapi\.kanban\.updateBoard\s*\([^)]*\bautonomy\b/.test(all)) wrong.push("Work on its own is not api.kanban.updateBoard with autonomy");
  if (!/\bapi\.kanban\.selectBoard\s*\(/.test(all)) wrong.push("Open Arete's board does not call api.kanban.selectBoard");
  const station = codeOf(read(STATION) ?? "");
  if (!/\bsetActiveTab\s*\(\s*['"]kanban['"]\s*\)/.test(station)) wrong.push(STATION + " never turns to the kanban tab");
  else if (!/[oO]penBoard\s*\([\s\S]{0,200}?setActiveTab\s*\(\s*['"]kanban['"]\s*\)/.test(station)) wrong.push(STATION + " turns to the kanban tab outside the board press, so it does not wait for selectBoard");
  const launch = codeOf(read(LAUNCH) ?? "");
  if (!launch) wrong.push(LAUNCH + " is not there");
  else {
    for (const row of ["arete.scout", "arete.judge", "arete.housekeeping", "arete.housekeeping-judge"]) if (!launch.includes("'" + row + "'") && !launch.includes('"' + row + '"')) wrong.push(LAUNCH + " names no " + row + " row");
    if (!/\bapi\.agentLaunch\.saveRow\s*\(/.test(launch)) wrong.push(LAUNCH + " does not save through api.agentLaunch.saveRow");
  }
  if (wrong.length > 0) return broken([...new Set(wrong)].join("; "));
  return held("go, stop, judge and settings are calls of the line's own mount (api.arete or api.housekeeping), Bring back is api.housekeeping.restore, projects go whole, autonomy is the board PATCH, the slots are each line's two rows, and the board opens by selectBoard then the kanban tab");
});
