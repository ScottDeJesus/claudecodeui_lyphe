// protects: src/modules/at-work/hooks/useCpuReading.ts, src/modules/at-work/AtWorkBench.tsx
// writes: none
//
// A FAILED CPU READ IS SAID (card c-2705, the diagnosis's ALSO place, unconfirmed there). GET /api/settings/cpu-load and
// /api/settings/cpu-limit are both answered 500 before At work opens; the page is read for up to 5 s. The bench ([data-at-work-bench])
// must hold words naming the CPU and saying it could not be read, where its meter would stand. Before the cure useCpuReading left
// both figures null and the bench drew nothing when nobody waited: a failed read looked like no reading. No model call, nothing written.

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { walkAtWork, tailOf, sizeName, PAGE_HEAD, FAILED_WORDS } from "../lib/at_work_reads.mjs";

const PROBE = `async ({page}) => page.evaluate(async () => {` + PAGE_HEAD + `
  const re = new RegExp(${JSON.stringify(FAILED_WORDS)}, 'i');
  const said = () => { const b = document.querySelector('[data-at-work-bench]'); const t = b ? b.innerText : ''; return /cpu/i.test(t) && re.test(t) ? t : null; };
  let text = null;
  for (let i = 0; i < 50 && text === null; i += 1) { text = said(); if (text === null) await sleep(100); }
  const bench = document.querySelector('[data-at-work-bench]');
  return { probe: 'cpu', width: innerWidth, load: await status('/api/settings/cpu-load'), limit: await status('/api/settings/cpu-limit'),
    drawn: !!document.querySelector('[data-at-work]'), bench: !!bench, meter: !!document.querySelector('[data-at-work-cpu]'), said: text ? text.trim().slice(0, 160) : null };
})`;

const steps = [{ fake: "/api/settings/cpu-*", answer: 500 }, { open: "atwork" }, { step: "cpu", run: PROBE }];

runCase(async () => {
  const { ran, probes } = await walkAtWork(steps);
  const reads = probes.filter((p) => p.probe === "cpu");
  if (reads.length < 2) return cannotRun("the walk gave " + reads.length + " of 2 readings (exit " + ran.status + "): " + tailOf(ran));
  const off = reads.find((p) => p.load !== 500 || p.limit !== 500 || p.meter || !p.drawn);
  if (off) return cannotRun(sizeName(off.width) + ": At work not drawn or the CPU reads not faked (load " + off.load + ", limit " + off.limit + ", meter " + off.meter + ")");
  const wrong = reads.filter((r) => r.said === null).map((r) => sizeName(r.width) + ": the bench " + (r.bench ? "has no words saying the CPU could not be read" : "is absent: a failed CPU read draws nothing") + " (src/modules/at-work/hooks/useCpuReading.ts, src/modules/at-work/AtWorkBench.tsx)");
  if (wrong.length) return broken(wrong.join("; "));
  return held("the bench said the CPU could not be read when both reads failed, at 1440 and 390 wide");
});