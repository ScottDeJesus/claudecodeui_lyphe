// protects: src/modules/cerberus/fixes/FixOpenings.tsx, src/modules/cerberus/fixes/FixProblemRow.tsx, src/modules/cerberus/fixes/FixStandingLine.tsx, src/modules/cerberus/fixes/FixesView.tsx, src/modules/cerberus/fixes/fixModel.ts, src/modules/cerberus/fixes/fixRefusal.ts, src/modules/cerberus/fixes/useFixActions.ts, src/shared/api.ts, src/modules/cerberus/context/CerberusProvider.tsx
// writes: none
// EVERY PRESS OF THE FIXES PAGE GOES THROUGH THE DOOR THAT OWNS IT. Fix on its own: the kanban board's own PATCH
// (api.kanban.updateBoard, PATCH /api/kanban/boards/:id) with autonomy. Fixers at once: the bug board's settings door
// (api.settings.saveBugBoard, PUT /api/kanban-dispatch/settings) with diagnosedWidth. Run it and Run it on its own: runEntry and
// setAuto, reaching POST /api/cerberus/catalog/:id/run and PUT /api/cerberus/catalog/:id/auto. Start again and Close the ticket:
// api.cerberus.restartFix and closeFix, POST /api/cerberus/fix/:node/:service/:check/restart and /close. Open Cerberus's board:
// api.kanban.selectBoard, then the Bugs view (setActiveTab('kanban')). No file of the fixes folder fetches on its own.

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

const FIXES = "src/modules/cerberus/fixes";
const API = "src/shared/api.ts";
const PROVIDER = "src/modules/cerberus/context/CerberusProvider.tsx";
const PRESSES = [
  [/\bapi\.kanban\.updateBoard\s*\([^;]{0,160}\bautonomy\b/, "Fix on its own does not write the board's autonomy through api.kanban.updateBoard"],
  [/\bapi\.settings\.saveBugBoard\s*\(\s*\{[^}]*\bdiagnosedWidth\b/, "Fixers at once does not write diagnosedWidth through api.settings.saveBugBoard"],
  [/\bapi\.cerberus\.restartFix\s*\(/, "Start again does not call api.cerberus.restartFix"],
  [/\bapi\.cerberus\.closeFix\s*\(/, "Close the ticket does not call api.cerberus.closeFix"],
  [/\brunEntry\s*\(/, "Run it calls no runEntry"],
  [/\bsetAuto\s*\(/, "Run it on its own calls no setAuto"],
  [/\bapi\.kanban\.selectBoard\s*\(/, "Open Cerberus's board does not select the board"],
  [/setActiveTab\s*\(\s*['"]kanban['"]\s*\)/, "Open Cerberus's board does not bring the Bugs view forward"],
];
const DOORS = [
  [/updateBoard:[\s\S]{0,200}?\bpatch\(\s*\x60\/api\/kanban\/boards\/\$\{[^}]*\}\x60/, "api.kanban.updateBoard is not PATCH /api/kanban/boards/:id"],
  [/saveBugBoard:[\s\S]{0,240}?\bput\(\s*['"\x60]\/api\/kanban-dispatch\/settings['"\x60]/, "api.settings.saveBugBoard is not PUT /api/kanban-dispatch/settings"],
  [/restartFix:[\s\S]{0,240}?\bpost\(\s*\x60\/api\/cerberus\/fix\/\$\{[^\x60]*\}\/restart\x60/, "api.cerberus.restartFix is not POST /api/cerberus/fix/:node/:service/:check/restart"],
  [/closeFix:[\s\S]{0,240}?\bpost\(\s*\x60\/api\/cerberus\/fix\/\$\{[^\x60]*\}\/close\x60/, "api.cerberus.closeFix is not POST /api/cerberus/fix/:node/:service/:check/close"],
  [/runEntry:[\s\S]{0,160}?\bpost\(\s*\x60\/api\/cerberus\/catalog\/\$\{[^\x60]*\}\/run\x60/, "api.cerberus.runEntry is not POST /api/cerberus/catalog/:id/run"],
  [/setAuto:[\s\S]{0,160}?\bput\(\s*\x60\/api\/cerberus\/catalog\/\$\{[^\x60]*\}\/auto\x60/, "api.cerberus.setAuto is not PUT /api/cerberus/catalog/:id/auto"],
];

runCase(async () => {
  const files = sourcesUnder(FIXES);
  if (files.length === 0) return broken(FIXES + " holds no source");
  const all = files.map((rel) => codeOf(read(rel) ?? "")).join("\n");
  const api = codeOf(read(API) ?? "");
  const provider = codeOf(read(PROVIDER) ?? "");
  const wrong = [];
  for (const [re, why] of PRESSES) if (!re.test(all)) wrong.push(why);
  for (const [re, why] of DOORS) if (!re.test(api)) wrong.push(why);
  if (!/\bapi\.cerberus\.runEntry\s*\(/.test(all + "\n" + provider)) wrong.push("Run it reaches no api.cerberus.runEntry");
  if (!/\bapi\.cerberus\.setAuto\s*\(/.test(all + "\n" + provider)) wrong.push("Run it on its own reaches no api.cerberus.setAuto");
  for (const rel of files) if (/\bfetch\s*\(/.test(codeOf(read(rel) ?? ""))) wrong.push(rel + " fetches beside src/shared/api.ts");
  if (wrong.length > 0) return broken([...new Set(wrong)].join("; "));
  return held("the switch PATCHes the board's autonomy, the slider PUTs diagnosedWidth, Run it and its switch reach the catalog's run and auto, Start again and Close reach the fix routes, Open Cerberus's board selects it and shows the Bugs view; nothing in fixes fetches");
});
