// protects: src/modules/universe/utils/universeView.ts, src/modules/universe/utils/universeGraph.ts, src/modules/universe/utils/universePerf.ts, src/modules/universe/utils/universePulses.ts, src/modules/universe/utils/universeRepaint.ts, src/modules/universe/utils/universeSky.ts, src/modules/universe/utils/universeStarfield.ts, src/modules/universe/utils/universeTweaks.ts
// writes: none
//
// card-b-153-c-1762: after the re-export trim removed universeCamera.ts's re-exports, knip named exports of eight
// universe/utils files that no file takes (universeView's MIN_ZOOM, MAX_ZOOM, CameraHitTest, CameraMayDrag,
// CameraTrackInput, and types in the seven ALSO files). This case holds the cure: every name those eight files export
// (export const|let|var|function|class|type|interface|enum, export { … }) is named by another file under src/, server/
// or scripts/ that imports from that module (by its path, or through a barrel that re-exports it with export *), and
// universeView.ts still declares MIN_ZOOM = 0.01, MAX_ZOOM = 5 and the three Camera types it uses itself. The BROKEN
// line names each file with its untaken exports. UNIVERSE_UTILS_DIR reads another copy of the folder. Nothing is written.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const LIVE_DIR = path.join(REPO, "src/modules/universe/utils");
const DIR = process.env.UNIVERSE_UTILS_DIR || LIVE_DIR;
const FILES = ["universeView", "universeGraph", "universePerf", "universePulses", "universeRepaint", "universeSky", "universeStarfield", "universeTweaks"];
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const walk = (root) => fs.existsSync(root)
  ? fs.readdirSync(root, { recursive: true }).filter((f) => /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(f) && !f.includes("node_modules")).map((f) => path.join(root, f))
  : [];
const exportsOf = (code) => {
  const out = new Set();
  for (const m of code.matchAll(/^\s*export\s+(?:declare\s+)?(?:default\s+)?(?:async\s+)?(?:const|let|var|function\*?|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm)) out.add(m[1]);
  for (const m of code.matchAll(/^\s*export\s+(?:type\s+)?\{([^}]*)\}(?!\s*from)/gm))
    for (const part of m[1].split(",")) { const n = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/).pop().trim(); if (n) out.add(n); }
  return [...out];
};

runCase(async () => {
  const wrong = [];
  const others = [...walk(path.join(REPO, "src")), ...walk(path.join(REPO, "server")), ...walk(path.join(REPO, "scripts"))]
    .map((f) => ({ f, code: strip(fs.readFileSync(f, "utf8")) }));
  for (const base of FILES) {
    const file = path.join(DIR, base + ".ts");
    if (!fs.existsSync(file)) { wrong.push(base + ".ts is gone"); continue; }
    const live = path.join(LIVE_DIR, base + ".ts");
    const spec = new RegExp("['\"][^'\"]*/" + base + "(\\.js|\\.ts)?['\"]");
    const barrels = others.filter(({ f, code }) => f !== live && new RegExp("export\\s*\\*\\s*from\\s*['\"][^'\"]*/" + base + "(\\.js|\\.ts)?['\"]").test(code))
      .map(({ f }) => path.basename(f).replace(/\.(ts|tsx|js|mjs)$/, "") === "index" ? path.basename(path.dirname(f)) : path.basename(f).replace(/\.(ts|tsx|js|mjs)$/, ""));
    const takers = others.filter(({ f, code }) => f !== live && (spec.test(code) || barrels.some((b) => new RegExp("['\"][^'\"]*/" + b + "(/index)?(\\.js|\\.ts)?['\"]").test(code))));
    const untaken = exportsOf(strip(fs.readFileSync(file, "utf8"))).filter((n) => !takers.some(({ code }) => new RegExp("\\b" + n.replace(/\$/g, "\\$") + "\\b").test(code)));
    if (untaken.length) wrong.push(base + ".ts: " + untaken.join(","));
  }
  const view = path.join(DIR, "universeView.ts");
  if (fs.existsSync(view)) {
    const code = strip(fs.readFileSync(view, "utf8"));
    if (!/^\s*(?:export\s+)?const\s+MIN_ZOOM\s*=\s*0\.01\b/m.test(code)) wrong.push("universeView.ts no longer declares MIN_ZOOM = 0.01");
    if (!/^\s*(?:export\s+)?const\s+MAX_ZOOM\s*=\s*5\b/m.test(code)) wrong.push("universeView.ts no longer declares MAX_ZOOM = 5");
    for (const t of ["CameraHitTest", "CameraMayDrag", "CameraTrackInput"])
      if (!new RegExp("^\\s*(?:export\\s+)?type\\s+" + t + "\\b", "m").test(code)) wrong.push("universeView.ts no longer declares type " + t);
  }
  if (wrong.length) return broken(("exported with no taker or lost — " + wrong.join("; ")).slice(0, 390));
  return held("every name the eight universe/utils files export is taken by another file under src/, server/ or scripts/, and universeView.ts still declares MIN_ZOOM 0.01, MAX_ZOOM 5, CameraHitTest, CameraMayDrag and CameraTrackInput");
});
