// protects: src/shared/ui/verve/astrolabe.css, src/shared/ui/KeyValueList.tsx, src/shared/ui/Opening.tsx, src/modules/at-work/AtWorkOpening.tsx, src/modules/arete/AreteOpenings.tsx, src/modules/cerberus/CerberusPanel.tsx, src/modules/cerberus/fixes/FixOpenings.tsx, src/modules/kanban/proposed/ProposedFeatures.tsx, src/modules/kanban/card-drawer/KanbanCardDrawer.tsx, src/modules/kanban/KanbanPanel.tsx, src/modules/project-workspace/places/PlaceTrail.tsx, src/modules/rnd/CandidateOpening.tsx
// writes: none
//
// AN OPENED CARD'S SOURCE LINE SHOWS WHOLE (card c-2772, a regression of c-2756: that card wrapped At work's own values in AtWorkOpening.tsx, and the kit's shared rules stayed cut).
// The kit's Opening, KeyValueList, Bulletin compare's EntrySide and the R&D candidate's card are mounted from the live dev client's own modules
// with words longer than any card is wide, at 1440x900 and 390x844 (lib/kit_cut.mjs). A source line (.ast-opening-source) whose own box or an ancestor's clip hides
// part of it, with no data-cut="intended" on it or above it, is cut; a hover title is not a way to read it. No model call, nothing written.

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { measureKit, judge } from "../lib/kit_cut.mjs";

runCase(async (t) => {
  const m = await measureKit(t);
  if (m.error) return cannotRun(m.error);
  const v = judge(m.probes, "eyebrow");
  if (v.why) return cannotRun(v.why);
  if (v.wrong) return broken(v.wrong);
  return held("the long source line of the kit's Opening and the R&D candidate's plate was whole or marked data-cut=\"intended\", at 1440 and 390 wide");
});
