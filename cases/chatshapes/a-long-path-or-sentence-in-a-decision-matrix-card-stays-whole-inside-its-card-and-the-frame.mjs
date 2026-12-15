// protects: src/modules/chat/transcript/shapes/DecisionMatrix.tsx, src/modules/chat/transcript/shapes/ShapeFrame.tsx
// writes: none
// A LONG PATH OR SENTENCE IN A DECISION-MATRIX CARD IS READ WHOLE (card c-2714: Options cards clip a long cell and the verdict badge, as Before/After does).
// On the live dev app at 1440x900 and 390x844 the app's own MarkdownBody is mounted over an Option | Pros | Cons | Verdict table and
// an Option | Pros | Cons table whose cells hold a long unbroken path, an endpoint and a long verdict. Every such text must end inside its
// own card and inside the overflow-hidden frame. Each failing place is named: DecisionMatrix.tsx option name / Pros cell / Cons cell /
// verdict badge. Nothing is written; the mount is removed.
import { broken, held, runCase } from "../lib/case.mjs";
import { judge } from "../lib/shape_fit.mjs";

const OPT = "/home/lyphe/.claude/claudecodeui_lyphe/server/modules/settings/cpuLimit.ts";
const PRO = "/home/lyphe/.claude/claudecodeui_lyphe/server/modules/settings/cpuLimitReader.ts";
const CON = "/api/settings/cpuLimit/with/a/very/long/unbroken/path/segmentAfterTheChange";
const VER = "Recommended for the settings route and every path under it";
const FOUR = "| Option | Pros | Cons | Verdict |\n|---|---|---|---|\n| " + OPT + " | " + PRO + " | " + CON + " | " + VER + " |\n| short | fast | slow | no |\n";
const THREE = "| Option | Pros | Cons |\n|---|---|---|\n| " + OPT + " | " + PRO + " | " + CON + " |\n| short | fast | slow |\n";

runCase(async (t) => {
  const places = (verdict) => [{ needle: OPT, place: "option name" }, { needle: PRO, place: "Pros cell" }, { needle: CON, place: "Cons cell" }].concat(verdict ? [{ needle: VER, place: "verdict badge" }] : []);
  const { fails, seen } = await judge(t, { file: "DecisionMatrix.tsx", fixtures: [
    { label: "4-col", markdown: FOUR, kind: "decision-matrix", frames: 1, places: places(true) },
    { label: "3-col", markdown: THREE, kind: "decision-matrix", frames: 1, places: places(false) },
  ] });
  if (fails.length) return broken("DecisionMatrix.tsx cut past card/frame edge: " + fails.join("; "));
  return held("every long Options value ends inside its card and the frame — " + seen.join(", "));
});
