// protects: src/modules/roadmap/RoadmapTab.tsx, src/modules/project-workspace/hooks/useRunnerLanding.ts, src/modules/project-workspace/WorkspaceMain.tsx
// writes: none
//
// THE ?roadmap= LANDING TURNS THE STRIP ONCE, WHERE IT ARRIVES (card: Tapping In flight on the roadmap page can be undone while the
// page is still loading, 2026-12-09). Since the face switch moved to the place's strip (PlacesContext), the strip is pressable before
// the lazily loaded RoadmapTab mounts. RoadmapTab held the landing's "turn once" memory (faceTurnedFor/turn) in its own state, empty at
// every mount, so its first render took the held openRoadmap as new and turned the strip back to the tree over his press. The turn
// belongs to the landing (useRunnerLanding / WorkspaceMain, through turnRoadmap('path')), and the view keeps no such memory.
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
  if (tab !== null) {
    const memory = tab.match(/\bopenRoadmap\s*!==\s*(?!null\b)([A-Za-z_$][\w$]*)/);
    if (memory) wrong.push(`RoadmapTab.tsx still keeps a mount-local memory of the ?roadmap= landing (openRoadmap !== ${memory[1]}), empty at every mount`);
    if (/setTurn\(\s*'path'\s*\)/.test(tab)) wrong.push("RoadmapTab.tsx still turns the strip to the tree for the ?roadmap= landing itself (setTurn('path'))");
  }
  const turnsTree = /turnRoadmap\(\s*'path'\s*\)/;
  if (!turnsTree.test(landing ?? "") && !turnsTree.test(main ?? "")) wrong.push("useRunnerLanding.ts (nor WorkspaceMain.tsx) makes no turnRoadmap('path') where the ?roadmap= landing arrives");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the ?roadmap= landing turns the strip to the tree where it arrives (turnRoadmap('path')); RoadmapTab keeps no mount-local memory of it and makes no turn of its own, so a press before it mounts stands");
});
