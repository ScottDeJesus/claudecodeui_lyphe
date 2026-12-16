// protects: src/modules/at-work/hooks/useAtWorkRoster.ts, src/modules/at-work/AtWorkFloor.tsx, src/modules/at-work/AtWorkPanel.tsx
// writes: none
//
// A FAILED LANDED-TODAY READ IS SAID (card c-2705, the diagnosis's ALSO place, unconfirmed there). GET /api/kanban-dispatch/dashboard
// is answered 500 before At work opens; the page is read for up to 5 s. The Bugs place of the floor ([data-at-work-place="bugs"])
// must hold words saying its landed-today count could not be read, so a failed read is told apart from none landed (the c-2691
// pattern). Before the cure useAtWorkRoster's `.catch(() => null)` left the count out, the same as a day with none. No model call.

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { walkAtWork, tailOf, sizeName, PAGE_HEAD, FAILED_WORDS } from "../lib/at_work_reads.mjs";

const PROBE = `async ({page}) => page.evaluate(async () => {` + PAGE_HEAD + `
  const re = new RegExp(${JSON.stringify(FAILED_WORDS)}, 'i');
  const place = () => document.querySelector('[data-at-work-place="bugs"]');
  const said = () => { const p = place(); const t = p ? p.innerText : ''; return re.test(t) ? t : null; };
  let text = null;
  for (let i = 0; i < 50 && text === null; i += 1) { text = said(); if (text === null) await sleep(100); }
  const p = place();
  return { probe: 'bugs', width: innerWidth, dashboard: await status('/api/kanban-dispatch/dashboard?board=all&days=2'), place: !!p, said: text ? text.trim().slice(0, 160) : null };
})`;

const steps = [{ fake: "/api/kanban-dispatch/dashboard*", answer: 500 }, { open: "atwork" }, { step: "bugs", run: PROBE }];

runCase(async () => {
  const { ran, probes } = await walkAtWork(steps);
  const reads = probes.filter((p) => p.probe === "bugs");
  if (reads.length < 2) return cannotRun("the walk gave " + reads.length + " of 2 readings (exit " + ran.status + "): " + tailOf(ran));
  const off = reads.find((p) => p.dashboard !== 500 || !p.place);
  if (off) return cannotRun(sizeName(off.width) + ": the Bugs place is not drawn or the dashboard read is not faked (dashboard " + off.dashboard + ", place " + off.place + ")");
  const wrong = reads.filter((r) => r.said === null).map((r) => sizeName(r.width) + ": the Bugs place has no words saying its landed-today count could not be read (src/modules/at-work/hooks/useAtWorkRoster.ts)");
  if (wrong.length) return broken(wrong.join("; "));
  return held("the Bugs place said its landed-today count could not be read when the dashboard read failed, at 1440 and 390 wide");
});