// protects: src/modules/schedules/ScheduleRow.tsx, src/modules/schedules/SchedulesPanel.tsx, cases/lib/schedules_cut.mjs
// writes: none
//
// THE SCHEDULES LIST SHOWS EVERY JOB'S WORDS WHOLE ON A PHONE (card c-2778). ScheduleRow.tsx wore Tailwind truncate on a job's name, purpose, Where cell
// and owner line at every width; a phone has no hover, so the words a hover title held were out of reach.
// GET /api/schedules is answered with three cron jobs whose words are far wider than a phone (lib/schedules_cut.mjs), and the screen is opened at 1440x900 and
// 390x844. At 390 every name, purpose, Where path and owner line must be whole: no clip or ellipsis of its own or an ancestor's (data-cut="intended" does
// not excuse a phone's list, where nothing else shows the words), and none running past the screen's edge. At 1440 the desk's two panes are drawn instead,
// which the walk checks it saw. No model call, nothing written (the faked read is a GET).

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { walkSchedules, cutsOf } from "../lib/schedules_cut.mjs";

const SITES = {
  name: "src/modules/schedules/ScheduleRow.tsx: the name span's truncate",
  purpose: "src/modules/schedules/ScheduleRow.tsx: the purpose paragraph's truncate",
  where: "src/modules/schedules/ScheduleRow.tsx: the Where cell's truncate",
  owner: "src/modules/schedules/ScheduleRow.tsx: the owner and source line's truncate",
  schedule: "src/modules/schedules/ScheduleRow.tsx: the schedule cell",
};

runCase(async () => {
  const { probes, why } = await walkSchedules();
  if (why) return cannotRun(why);
  const phone = probes.find((p) => p.width < 600);
  const desk = probes.find((p) => p.width >= 1000);
  if (!phone || phone.desk || !desk || !desk.desk) return cannotRun("the walk did not read a phone list and a desk pane (saw " + probes.map((p) => p.width + "px desk=" + p.desk).join("; ") + ")");
  const wrong = cutsOf(phone, "row", SITES, { meant: false });
  if (wrong.length) return broken(wrong.length + " cut words on the phone list: " + wrong.slice(0, 8).join("; "));
  return held("the phone list drew all " + phone.items.length + " of its name, purpose, Where, owner and schedule words whole, none clipped or past the edge, at 390 wide");
});
