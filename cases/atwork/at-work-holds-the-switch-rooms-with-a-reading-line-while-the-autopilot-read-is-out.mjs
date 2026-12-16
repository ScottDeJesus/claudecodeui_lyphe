// protects: src/shared/hooks/useAutopilot.ts, src/modules/at-work/AtWorkSwitches.tsx, src/modules/at-work/AtWorkPanel.tsx
// writes: none
//
// WHILE THE AUTOPILOT READ IS OUT, THE SWITCH GROUP'S ROOM IS HELD (card c-2705). GET /api/autopilot is delayed 15 s before At work opens;
// the page is sampled every 100 ms until the switches are drawn. In the first sample that has the floor, a quiet "reading the
// switches" line must stand above the floor (where the switches will stand), and the floor's top edge must be at the same y (within
// 2 px) in the last sample before the answer and in the one after it. Before the cure the group drew nothing until the answer and
// pushed the floor down 365 px at 390 wide and 141 px at 1440 (measured 2026-12-15). No model call, nothing written.

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { walkAtWork, tailOf, sizeName, PAGE_HEAD } from "../lib/at_work_reads.mjs";

const SAMPLER = `async ({page}) => page.evaluate(async () => {` + PAGE_HEAD + `
  const samples = [];
  const start = Date.now();
  let answered = 0;
  while (Date.now() - start < 22000) {
    const top = floorTop();
    const switches = !!document.querySelector('[data-autopilot-switches]');
    const root = document.querySelector('[data-at-work]');
    const line = root ? leaf(root, /reading the switches/i) : null;
    const box = line ? line.getBoundingClientRect() : null;
    if (top !== null) samples.push({ t: Date.now() - start, top, switches, line: line ? { bottom: round(box.bottom), width: round(box.width) } : null });
    if (switches && ++answered >= 3) break;
    await sleep(100);
  }
  const waiting = samples.filter((s) => !s.switches);
  return { probe: 'read-out', width: innerWidth, first: samples[0] || null, before: waiting[waiting.length - 1] || null, after: samples[samples.length - 1] || null, waitingSamples: waiting.length };
})`;

const steps = [{ fake: "/api/autopilot", answer: "delay", ms: 15000 }, { open: "atwork" }, { step: "sample", run: SAMPLER }];

runCase(async () => {
  const { ran, probes } = await walkAtWork(steps);
  const reads = probes.filter((p) => p.probe === "read-out");
  if (reads.length < 2) return cannotRun("the walk gave " + reads.length + " of 2 readings (exit " + ran.status + "): " + tailOf(ran));
  const wrong = [];
  for (const r of reads) {
    const where = sizeName(r.width);
    if (!r.first || !r.before || r.waitingSamples === 0) return cannotRun(where + ": the answer came before the floor was first sampled");
    if (!r.after.switches) return cannotRun(where + ": the delayed read never answered within the sampling");
    if (r.first.line === null) wrong.push(where + ": no \"reading the switches\" line stood while the read was out (src/shared/hooks/useAutopilot.ts, src/modules/at-work/AtWorkSwitches.tsx)");
    else if (r.first.line.bottom > r.first.top + 1) wrong.push(where + ": the reading line stood below the floor's top, not where the switches will stand");
    const moved = Math.round((r.after.top - r.before.top) * 10) / 10;
    if (Math.abs(moved) > 2) wrong.push(where + ": the floor's top moved " + moved + " px when the read answered (" + r.before.top + " -> " + r.after.top + ") (src/modules/at-work/AtWorkSwitches.tsx)");
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("a reading line stood above the floor while the read was out and the floor did not move when it answered, at 1440 and 390 wide");
});