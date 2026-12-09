// protects: src/shared/constants.ts, src/modules/roadmap/RoadmapTab.tsx, src/modules/project-workspace/context/PlacesContext.tsx, src/modules/project-workspace/WorkspaceMain.tsx
// writes: none
//
// ONE ROW OF TABS ON THE ROADMAP (2026-12-08, Scott: fix the double tabs). The Roadmap place's strip (Roadmap, Asks, Universe) stood
// over the Roadmap view's own switch (Roadmap, Stack, In flight): two rows, Roadmap in both. The view's three faces are now faces of
// the place's one strip, as the R&D view's are of Autopilot's; the workspace says the face and the view draws no switch inside it.
// Files are read as text, comments left out; nothing is imported or run.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const codeOf = (text) => text.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");
const read = (rel) => { try { return codeOf(fs.readFileSync(path.join(ROOT, rel), "utf8")); } catch { return ""; } };

runCase(async () => {
  const wrong = [];
  const constants = read("src/shared/constants.ts");
  const group = constants.slice(constants.indexOf("  roadmap: {"), constants.indexOf("  cerberus: {"));
  const order = [...group.matchAll(/id: '(\w+)', tab: '(\w+)', sub: (null|'\w+')/g)].map((m) => `${m[1]}:${m[2]}:${m[3].replace(/'/g, "")}`).join(" ");
  if (order !== "roadmap:runner:path stack:runner:stack inFlight:runner:inFlight asks:inbox:roadmap universe:universe:null") wrong.push("the Roadmap place's faces are " + order);

  const tab = read("src/modules/roadmap/RoadmapTab.tsx");
  if (!/const (?:stood|face): Face = strip === null \? ownFace : strip\.roadmapFace;/.test(tab)) wrong.push("RoadmapTab does not take its face from the place's strip");
  if (!/\{strip === null && \(/.test(tab)) wrong.push("RoadmapTab draws its own switch inside the workspace");

  const places = read("src/modules/project-workspace/context/PlacesContext.tsx");
  if (!/each\.tab === 'runner' \? roadmapFace/.test(places)) wrong.push("PlacesContext does not match the Roadmap view's face");
  if (!/if \(face\.tab === 'runner'\) setRoadmapFace\(face\.sub\);/.test(places)) wrong.push("PlacesContext does not turn the Roadmap view's face");

  const main = read("src/modules/project-workspace/WorkspaceMain.tsx");
  if (!/counts=\{\{ inFlight: /.test(main) || !/attention=\{\{ inFlight: /.test(main)) wrong.push("WorkspaceMain's strip gives In flight no count or no amber");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the Roadmap place has one strip (Roadmap, Stack, In flight, Asks, Universe); the view takes its face from it and draws no switch of its own inside the workspace; In flight keeps its count and its amber");
});
