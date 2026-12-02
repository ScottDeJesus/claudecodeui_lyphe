// protects: src/modules/roadmap/index.ts, src/modules/roadmap/hooks/useRoadmapCard.tsx, docs/MANUAL.md
// writes: none
//
// Card "roadmap/index.ts re-exports the RoadmapCardFacts type, which nothing outside the module names" (b-158 c-1771):
// the barrel re-exported the hook's return type, but no file outside src/modules/roadmap names it; CardStage takes the
// hook. The card removes the type re-export and redraws MANUAL.md's index.ts barrel row. This case holds that: no barrel
// line names RoadmapCardFacts; no file under src/ outside the module names it; hooks/useRoadmapCard.tsx still exports the
// type (it is the hook's own return type); MANUAL.md's barrel row (the table row opening `index.ts` and naming RoadmapFeed and useRoadmapCard)
// names neither RoadmapCardFacts nor RoadmapWidgetBody, RoadmapWidgetFullscreenBody, useStepPhrase, dotStateOf, PanelDot,
// and names RoadmapCircle and RoadmapStanding; a signed-in page at 1440x900 and 390x844 imports the barrel from the dev
// client and it loads with its nine runtime doors. ROADMAP_BARREL_FILE reads another copy of the barrel's source (the
// runtime import is always the live one). A BROKEN line names each thing found wrong. Nothing is written.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const FILE = process.env.ROADMAP_BARREL_FILE || path.join(REPO, "src/modules/roadmap/index.ts");
const HOOK = path.join(REPO, "src/modules/roadmap/hooks/useRoadmapCard.tsx");
const MANUAL = path.join(REPO, "docs/MANUAL.md");
const MODULE = path.join(REPO, "src/modules/roadmap") + path.sep;
const BARREL = "/src/modules/roadmap/index.ts";
const DOORS = ["RoadmapFeed", "RoadmapTab", "useRoadmap", "FeatureFacts", "EpicPanel", "useRoadmapCard", "RoadmapDialogHost", "RoadmapCircle", "RoadmapStanding"];
const GONE = ["RoadmapCardFacts", "RoadmapWidgetBody", "RoadmapWidgetFullscreenBody", "useStepPhrase", "dotStateOf", "PanelDot"];
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(e.name)) out.push(p);
  }
  return out;
}

runCase(async (t) => {
  const wrong = [];
  const said = [];
  const src = fs.readFileSync(FILE, "utf8");
  const named = src.split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => /\bRoadmapCardFacts\b/.test(l));
  if (named.length) wrong.push(`barrel line ${named.map(([n]) => n).join(", ")} still names RoadmapCardFacts`);
  const outside = walk(path.join(REPO, "src")).filter((f) => !f.startsWith(MODULE) && /\bRoadmapCardFacts\b/.test(fs.readFileSync(f, "utf8")));
  if (outside.length) wrong.push(`RoadmapCardFacts named outside the module by ${outside.map((f) => path.relative(REPO, f)).join(", ")}`);
  let hook = "";
  try { hook = fs.readFileSync(HOOK, "utf8"); } catch { wrong.push("hooks/useRoadmapCard.tsx is gone"); }
  if (hook && !/export\s+(type|interface)\s+RoadmapCardFacts\b/.test(hook)) wrong.push("useRoadmapCard.tsx no longer exports the type RoadmapCardFacts");
  let rows = [];
  try { rows = fs.readFileSync(MANUAL, "utf8").split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => /^\|\s*`index\.ts`/.test(l) && /\bRoadmapFeed\b/.test(l) && /\buseRoadmapCard\b/.test(l)); } catch { wrong.push("docs/MANUAL.md cannot be read"); }
  if (rows.length !== 1) wrong.push(`MANUAL.md holds ${rows.length} index.ts rows naming RoadmapFeed and useRoadmapCard, not one`);
  for (const [n, l] of rows) {
    const still = GONE.filter((k) => new RegExp("\\b" + k + "\\b").test(l));
    if (still.length) wrong.push(`MANUAL.md line ${n} still names ${still.join(", ")}`);
    const lacks = ["RoadmapCircle", "RoadmapStanding"].filter((k) => !new RegExp("\\b" + k + "\\b").test(l));
    if (lacks.length) wrong.push(`MANUAL.md line ${n} lacks ${lacks.join(", ")}`);
  }
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const got = await page.evaluate(async (barrel) => {
      try { return { w: window.innerWidth, names: Object.keys(await import(barrel)) }; }
      catch (e) { return { w: window.innerWidth, error: String((e && e.message) || e).slice(0, 160) }; }
    }, BARREL);
    if (got.w !== size.viewport.width) wrong.push(`the page opened ${got.w} wide, not ${size.name}`);
    if (got.error) { wrong.push(`at ${size.name} the barrel would not load: ${got.error}`); continue; }
    const lost = DOORS.filter((k) => !got.names.includes(k));
    if (lost.length) wrong.push(`at ${size.name} the barrel lost ${lost.join(", ")}`);
    else said.push(`${size.name}: barrel ${got.names.length} exports`);
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held(`the roadmap barrel names no RoadmapCardFacts, nothing outside the module names it, the hook still exports it, MANUAL.md's barrel row is current; ${said.join("; ")}`);
});
