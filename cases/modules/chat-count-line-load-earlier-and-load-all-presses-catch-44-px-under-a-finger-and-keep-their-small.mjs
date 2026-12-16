// The transcript's legacy count line's Load earlier messages and Load all messages presses can each be hit over 44x44 px under a finger and still draw as small underlined text (card c-2730).
//
// The component is built from disk and drawn with React 18.3.1's UMD build and the repo's own Tailwind stylesheet on a fresh page of the checks
// browser (lib/finger_press_draw.mjs), at 1440x900 and 390x844 (the phone is a touch screen). A press's catch is read by hit-testing: the run of
// points through its centre where the press answers elementFromPoint. At 390 each press must be hit over at least 44 px both ways; at both widths
// its drawn box stays under 30 px tall (the catch is transparent). The pane is drawn with two messages loaded and one shown, no more to fetch, so its count line and its two presses draw; its rows are stood in for. Nothing is written.
//
// protects: src/modules/chat/transcript/ChatMessagesPane.tsx, src/shared/ui/fingerCatch.ts
// writes: none

import { broken, held, runCase } from "../lib/case.mjs";
import { REPO, drawPresses, judge } from "../lib/finger_press_draw.mjs";
import fs from "node:fs";
import path from "node:path";

const REL = "src/modules/chat/transcript/ChatMessagesPane.tsx";

runCase(async (t) => {
  if (!fs.existsSync(path.join(REPO, REL))) return broken(REL + ": the file is gone");
  const r = await drawPresses(t, "count");
  if (r.fail) return broken(REL + ": " + r.fail);
  const { found, judged } = judge(r, REL, null, 2);
  if (found.length) return broken(found.join("; "));
  return held("at 390 all " + judged + " count-line presses can be hit over 44x44 px, and at both widths each is drawn under 30 px tall");
});
