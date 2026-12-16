// protects: src/shared/hooks/useAutopilot.ts, src/modules/at-work/AtWorkSwitches.tsx
// writes: none
//
// A FAILED AUTOPILOT READ IS SAID, WITH A WAY TO TRY AGAIN (card c-2705). GET /api/autopilot is answered 500, then aborted, then 200 with
// a body that is no picture, before At work opens each time. Every time, a role=alert line naming the switches and saying they could
// not be read must stand above the floor with a try-again button; in the 500 walk the fake is then lifted and the button pressed,
// and the master switch and its routines must come to the page. Before the cure a failed read and a read still out were the same
// nothing: no switch group, no alert (measured 2026-12-15). No model call, nothing written (the faked reads are GETs).

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { walkAtWork, tailOf, sizeName, PAGE_HEAD, FAILED_WORDS } from "../lib/at_work_reads.mjs";

const FAIL = `async ({page}) => page.evaluate(async (variant) => {` + PAGE_HEAD + `
  const re = new RegExp(${JSON.stringify(FAILED_WORDS)}, 'i');
  const find = () => [...document.querySelectorAll('[role="alert"]')].find((e) => /switch/i.test(e.textContent || ''));
  let alert = null;
  for (let i = 0; i < 60 && !alert; i += 1) { alert = find(); if (!alert) await sleep(100); }
  await sleep(300);
  alert = find();
  const top = floorTop();
  const root = document.querySelector('[data-at-work]');
  const button = root ? [...root.querySelectorAll('button')].find((b) => /try again|retry/i.test((b.textContent || '') + ' ' + (b.getAttribute('aria-label') || ''))) : null;
  const box = alert ? alert.getBoundingClientRect() : null;
  const bb = button ? button.getBoundingClientRect() : null;
  return {
    probe: 'failed', variant, width: innerWidth, served: await status('/api/autopilot'),
    alert: alert ? alert.textContent.trim().slice(0, 160) : null, saysFailed: alert ? re.test(alert.textContent) : false,
    alertAbove: alert && top !== null ? box.bottom <= top + 1 : null,
    button: button ? (button.textContent || '').trim() : null, buttonAbove: button && top !== null ? bb.bottom <= top + 1 : null,
    switches: !!document.querySelector('[data-autopilot-switches]'),
  };
}, ${JSON.stringify("VARIANT")})`;

const RETRY = `async ({page}) => page.evaluate(async () => {` + PAGE_HEAD + `
  const root = document.querySelector('[data-at-work]');
  const button = root ? [...root.querySelectorAll('button')].find((b) => /try again|retry/i.test((b.textContent || '') + ' ' + (b.getAttribute('aria-label') || ''))) : null;
  if (!button) return { probe: 'retry', width: innerWidth, pressed: false };
  button.click();
  let switches = false;
  for (let i = 0; i < 80 && !switches; i += 1) { switches = !!document.querySelector('[data-autopilot-switches]'); if (!switches) await sleep(100); }
  await sleep(200);
  return { probe: 'retry', width: innerWidth, pressed: true, switches, routines: document.querySelectorAll('[data-autopilot-routine]').length, alertLeft: !![...document.querySelectorAll('[role="alert"]')].find((e) => /switch/i.test(e.textContent || '')) };
})`;

const fail = (variant) => ({ step: "failed " + variant, run: FAIL.replace('"VARIANT"', JSON.stringify(variant)) });
// One walk per variant, a fresh page each: every variant's read is its page's first, so no server frame is needed to cause one.
const walks = [
  [{ fake: "/api/autopilot", answer: 500 }, { open: "atwork" }, fail("500"), { fake: "/api/autopilot", answer: "lift" }, { step: "retry", run: RETRY }],
  [{ fake: "/api/autopilot", answer: "abort" }, { open: "atwork" }, fail("abort")],
  [{ fake: "/api/autopilot", answer: 200, body: { nope: true } }, { open: "atwork" }, fail("malformed")],
];
const SERVED = { 500: 500, abort: "abort", malformed: 200 };

runCase(async () => {
  const probes = [];
  let ran = null;
  for (const steps of walks) { const w = await walkAtWork(steps); ran = w.ran; probes.push(...w.probes); }
  const failed = probes.filter((p) => p.probe === "failed");
  const retried = probes.filter((p) => p.probe === "retry");
  if (failed.length < 6 || retried.length < 2) return cannotRun("the walk gave " + failed.length + " of 6 failed-read readings and " + retried.length + " of 2 retries (exit " + ran.status + "): " + tailOf(ran));
  const off = failed.find((p) => p.served !== SERVED[p.variant]);
  if (off) return cannotRun(off.variant + " at " + sizeName(off.width) + ": the faked /api/autopilot answered " + off.served);
  const wrong = [];
  for (const r of failed) {
    const where = r.variant + " read, " + sizeName(r.width);
    if (r.alert === null) { wrong.push(where + ": no role=alert line names the switches (src/shared/hooks/useAutopilot.ts, src/modules/at-work/AtWorkSwitches.tsx)"); continue; }
    if (!r.saysFailed) wrong.push(where + ": the alert does not say the switches could not be read: \"" + r.alert + "\"");
    if (r.alertAbove === false) wrong.push(where + ": the alert stands below the floor's top, not where the switches would");
    if (r.button === null) wrong.push(where + ": the alert has no try-again button");
    else if (r.buttonAbove === false) wrong.push(where + ": the try-again button stands below the floor's top");
    if (r.switches) wrong.push(where + ": switches stand beside a failed read");
  }
  for (const r of retried) {
    const where = "retry, " + sizeName(r.width);
    if (!r.pressed) wrong.push(where + ": no try-again button to press (src/shared/hooks/useAutopilot.ts)");
    else if (!r.switches || r.routines < 1) wrong.push(where + ": pressing try-again with the fake lifted brought no switch group (switches " + r.switches + ", routines " + r.routines + ")");
    else if (r.alertLeft) wrong.push(where + ": the failure line stayed after the read answered");
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("a 500, an abort and a malformed body each drew the alert with its try-again button above the floor, and a press brought the switches, at 1440 and 390 wide");
});