// protects: src/modules/roadmap/RoadmapTab.tsx, src/modules/project-workspace/hooks/useRunnerLanding.ts, src/modules/project-workspace/WorkspaceMain.tsx
// writes: none
//
// THE ?runner= LANDING TURNS THE STRIP WHERE IT ARRIVES, AND THE VIEW FORCES NO FACE (card: Tapping In flight on the roadmap page can
// be undone while the page is still loading, 2026-12-09 — the diagnosis's ALSO). RoadmapTab read its face as In flight whenever
// revealPlan was held, and lastStood started as the face the strip already showed, so a press on the tree or Stack made before the
// lazy view mounted was not seen as a press and its layout effect turned the strip back to In flight. The turn belongs to the landing
// (useRunnerLanding / WorkspaceMain, through turnRoadmap('inFlight')); the view takes the face the strip says.
// Files are read as text, comments left out; nothing is imported or run.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const codeOf = (text) => text.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");
const read = (rel) => { try { return codeOf(fs.readFileSync(path.join(ROOT, rel), "utf8")); } catch { return null; } };

runCase(async () => {
  const wrong = [];
  const tab = read("src/modules/roadmap/RoadmapTab.tsx");
  const landing = read("src/modules/project-workspace/hooks/useRunnerLanding.ts");
  const main = read("src/modules/project-workspace/WorkspaceMain.tsx");
  if (tab === null) wrong.push("src/modules/roadmap/RoadmapTab.tsx is missing");
  if (landing === null) wrong.push("src/modules/project-workspace/hooks/useRunnerLanding.ts is missing");
  if (tab !== null && /revealPlan\s*!==\s*null\s*\?\s*'inFlight'/.test(tab)) wrong.push("RoadmapTab.tsx still forces In flight while revealPlan is held (revealPlan !== null ? 'inFlight'), over a press made before it mounted");
  const turnsInFlight = /turnRoadmap\(\s*'inFlight'\s*\)/;
  if (!turnsInFlight.test(landing ?? "") && !turnsInFlight.test(main ?? "")) wrong.push("useRunnerLanding.ts (nor WorkspaceMain.tsx) makes no turnRoadmap('inFlight') where the ?runner= landing arrives");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the ?runner= landing turns the strip to In flight where it arrives (turnRoadmap('inFlight')); RoadmapTab forces no face while the reveal is held, so a press before it mounts stands");
});
