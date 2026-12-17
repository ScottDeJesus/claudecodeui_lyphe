// protects: src/modules/schedules/SchedulesPanel.tsx, src/modules/schedules/ScheduleDetail.tsx, cases/lib/schedules_cut.mjs
// writes: none
//
// THE SCHEDULES DESK MARKS ITS CUT LINES MEANT AND READS THE CHOSEN JOB WHOLE (card c-2778, the diagnosis's ALSO places). At a desk SchedulesPanel.tsx draws the
// jobs as a column whose name and schedule/last-run lines are truncated on purpose, the chosen job read whole beside it in ScheduleDetail. web-walk's cutoff
// check takes a cut as meant only when it carries data-cut="intended"; the column's two spans carried none, so the check counted them.
// GET /api/schedules is answered with three cron jobs whose words are far wider than the column (lib/schedules_cut.mjs), and the screen is opened at 1440x900 and
// 390x844. At 1440 every cut line in the column must carry the mark on it or above it, and the detail pane must draw the chosen job's name and purpose with
// no clip. At 390 the phone's list is drawn instead, which the walk checks it saw. No model call, nothing written (the faked read is a GET).

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { walkSchedules, cutsOf } from "../lib/schedules_cut.mjs";

const SITES = {
  name: "src/modules/schedules/SchedulesPanel.tsx: the desk column's name span",
  schedule: "src/modules/schedules/SchedulesPanel.tsx: the desk column's schedule and last-run line",
  purpose: "src/modules/schedules/ScheduleDetail.tsx: the opened job's purpose",
};

runCase(async () => {
  const { probes, why } = await walkSchedules();
  if (why) return cannotRun(why);
  const phone = probes.find((p) => p.width < 600);
  const desk = probes.find((p) => p.width >= 1000);
  if (!phone || phone.desk || !desk || !desk.desk) return cannotRun("the walk did not read a phone list and a desk pane (saw " + probes.map((p) => p.width + "px desk=" + p.desk).join("; ") + ")");
  const wrong = [...cutsOf(desk, "column", SITES, { meant: true }), ...cutsOf(desk, "detail", { ...SITES, name: "src/modules/schedules/ScheduleDetail.tsx: the opened job's name" }, { meant: false })];
  if (wrong.length) return broken(wrong.length + " cut words at the desk: " + wrong.slice(0, 8).join("; "));
  const cutMarked = desk.items.filter((i) => i.surface === "column" && i.raw > 0).length;
  return held("the desk column's " + cutMarked + " cut lines all carry data-cut=\"intended\" and the opened job's name and purpose are whole, at 1440 wide");
});
