// protects: src/modules/chat/transcript/shapes/BeforeAfter.tsx, src/modules/chat/transcript/shapes/ShapeFrame.tsx
// writes: none
// A LONG UNBROKEN PATH OR ENDPOINT IN A BEFORE/AFTER PAIR IS READ WHOLE (card: the Before/After shape cuts a cell that holds one long path; the plain table showed it whole).
// On the live dev app at 1440x900 and 390x844 the app's own MarkdownBody is mounted over a two-column Before | After table and a
// three-column Endpoint | Before | After table, each row's cells holding one long unbroken string. Every such text must end inside
// its own card and inside the overflow-hidden frame. Each failing place is named: BeforeAfter.tsx two-column Before cell / After cell,
// three-column row heading value / Before cell / After cell. Nothing is written; the mount is removed.
import { broken, held, runCase } from "../lib/case.mjs";
import { judge } from "../lib/shape_fit.mjs";

const PB = "/home/lyphe/.claude/claudecodeui_lyphe/server/modules/settings/cpuLimit.ts";
const PA = "/home/lyphe/.claude/claudecodeui_lyphe/server/modules/settings/cpuLimitReader.ts";
const EP = "PUT /api/settings/cpuLimit/with/a/very/long/unbroken/path/segmentAfterTheChange";
const EB = "/api/settings/cpuLimit/with/a/very/long/unbroken/path/segmentBefore";
const EA = "/api/settings/cpuLimit/with/a/very/long/unbroken/path/segmentAfter";
const TWO = "| Before | After |\n|---|---|\n| " + PB + " | " + PA + " |\n| a short one | another short one |\n";
const THREE = "| Endpoint | Before | After |\n|---|---|---|\n| " + EP + " | " + EB + " | " + EA + " |\n| GET /x | a | b |\n";

runCase(async (t) => {
  const { fails, seen } = await judge(t, { file: "BeforeAfter.tsx", fixtures: [
    { label: "2-col", markdown: TWO, kind: "before-after", frames: 1, places: [{ needle: PB, place: "Before cell" }, { needle: PA, place: "After cell" }] },
    { label: "3-col", markdown: THREE, kind: "before-after", frames: 1, places: [{ needle: EP, place: "row heading value" }, { needle: EB, place: "Before cell" }, { needle: EA, place: "After cell" }] },
  ] });
  if (fails.length) return broken("BeforeAfter.tsx cut past card/frame edge: " + fails.join("; "));
  return held("every long Before/After value ends inside its card and the frame — " + seen.join(", "));
});
