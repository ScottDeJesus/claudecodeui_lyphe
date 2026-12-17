// protects: src/shared/ui/verve/astrolabe.css, src/shared/ui/KeyValueList.tsx, src/shared/ui/Opening.tsx, src/modules/at-work/AtWorkOpening.tsx, src/modules/kanban/BugBoardOpening.tsx, src/modules/kanban/card-drawer/DrawerIssuesAndTokens.tsx, src/modules/kanban/proposed/ProposalOpening.tsx, src/modules/proving-views/bulletin-compare/EntrySide.tsx, src/modules/rnd/CandidateOpening.tsx, src/modules/schedules/ScheduleDetail.tsx, src/modules/test-suite/CaseSheet.tsx
// writes: none
//
// AN OPENED CARD'S VALUES SHOW WHOLE (card c-2772, a regression of c-2756: that card wrapped At work's own values in AtWorkOpening.tsx, and the kit's shared rules stayed cut).
// The kit's Opening, KeyValueList, Bulletin compare's EntrySide and the R&D candidate's card are mounted from the live dev client's own modules
// with words longer than any card is wide, at 1440x900 and 390x844 (lib/kit_cut.mjs). A value (.ast-kv dd) whose own box or an ancestor's clip hides
// part of it, with no data-cut="intended" on it or above it, is cut; a hover title is not a way to read it. No model call, nothing written.

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { measureKit, judge } from "../lib/kit_cut.mjs";

runCase(async (t) => {
  const m = await measureKit(t);
  if (m.error) return cannotRun(m.error);
  const v = judge(m.probes, "dd");
  if (v.why) return cannotRun(v.why);
  if (v.wrong) return broken(v.wrong);
  return held("every long value of the kit's opened card, Bulletin compare's entry and the R&D candidate was whole or marked data-cut=\"intended\", at 1440 and 390 wide");
});
