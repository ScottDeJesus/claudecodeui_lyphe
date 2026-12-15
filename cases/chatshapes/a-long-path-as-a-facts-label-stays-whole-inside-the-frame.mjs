// protects: src/modules/chat/transcript/shapes/FactCard.tsx, src/modules/chat/transcript/shapes/ShapeFrame.tsx
// writes: none
// A LONG UNBROKEN LABEL IN A FACTS GRID IS READ WHOLE (card c-2714: Details clips a long one-word label; the dd was already min-w-0, the dt was not).
// On the live dev app at 1440x900 and 390x844 the app's own MarkdownBody is mounted over two **Label:** value lines whose first label is
// one long unbroken file path. The label and the values must end inside the overflow-hidden frame. Each failing place is named:
// FactCard.tsx label (dt) / value (dd). Nothing is written; the mount is removed.
import { broken, held, runCase } from "../lib/case.mjs";
import { judge } from "../lib/shape_fit.mjs";

const LABEL = "/home/lyphe/.claude/claudecodeui_lyphe/server/modules/settings/cpuLimitReader.ts";
const VALUE = "327 lines, read once at boot";
const DOC = "**" + LABEL + ":** " + VALUE + "\n**Endpoint:** PUT /api/settings/cpu-limit\n";

runCase(async (t) => {
  const { fails, seen } = await judge(t, { file: "FactCard.tsx", fixtures: [
    { label: "facts", markdown: DOC, kind: "facts", frames: 1, places: [{ needle: LABEL, place: "label (dt)" }, { needle: VALUE, place: "value (dd)" }] },
  ] });
  if (fails.length) return broken("FactCard.tsx cut past frame edge: " + fails.join("; "));
  return held("the long Facts label and its values end inside the frame — " + seen.join(", "));
});
