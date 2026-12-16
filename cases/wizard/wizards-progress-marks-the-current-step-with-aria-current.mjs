// protects: src/modules/project-creation-wizard/WizardProgress.tsx
// writes: none
//
// THE WIZARD'S PROGRESS MARKER SAYS WHICH STEP IS CURRENT, NOT ONLY BY FILL (card c-2725, the ALSO place of its diagnosis). WizardProgress
// draws two round markers, the current one bg-primary and the others bg-muted or done-green, with no aria-current. The New project wizard
// is opened on places:new-project, read at step 1, taken to step 2 with Next (the credentials read is answered by the walk's fake with
// no tokens, so the card shows its public field), and read again: exactly one marker's own box or its wrapper carries aria-current
// (step, true or page), and it is the marker of the step the wizard is on. Nothing is submitted, nothing is written; no model call.
// Browser case at 1440x900 and 390x844.

import { runCase, held, broken, cannotRun } from "../lib/case.mjs";
import { walkAtWork, tailOf, sizeName } from "../lib/at_work_reads.mjs";
import { stepOf } from "../lib/folder_failed_read.mjs";

const FILE = "src/modules/project-creation-wizard/WizardProgress.tsx";

const BODY = String.raw`
  const out = await begin();
  await page.evaluate(() => window.dispatchEvent(new Event('places:new-project')));
  try { await page.waitForSelector(INPUT, { timeout: 15000 }); } catch (e) { out.noWizard = true; return out; }
  const readMarks = () => page.evaluate(([inputSel]) => {
    const root = document.querySelector(inputSel).closest('div.fixed');
    const marks = [...root.querySelectorAll('div.rounded-full')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.width < 48 && Math.abs(r.width - r.height) < 2 && /^[0-9]$|^$/.test((e.textContent || '').trim()); });
    return marks.map((e) => { const c = e.closest('[aria-current]'); return { current: c ? c.getAttribute('aria-current') : null, inside: c ? root.contains(c) && c !== root : false }; });
  }, [INPUT]);
  await page.fill(INPUT, '/tmp/zzfake-one');
  await sleep(1000);
  await page.keyboard.press('Escape');
  await sleep(300);
  await page.fill(GH, 'https:/' + '/github.com/zzfake/zzfake');
  await sleep(1000);
  out.s1 = await readMarks();
  await page.locator('div.fixed:has(' + INPUT + ')').getByRole('button', { name: 'Next', exact: true }).click();
  try { await page.waitForSelector('div.fixed button:has-text("Create Project")', { timeout: 10000 }); } catch (e) { out.noStep2 = true; return out; }
  await sleep(300);
  out.s2 = await page.evaluate(() => {
    const root = [...document.querySelectorAll('div.fixed')].find((x) => /Create Project/.test(x.innerText || ''));
    const marks = [...root.querySelectorAll('div.rounded-full')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.width < 48 && Math.abs(r.width - r.height) < 2; });
    return marks.map((e) => { const c = e.closest('[aria-current]'); return { current: c ? c.getAttribute('aria-current') : null, inside: c ? root.contains(c) && c !== root : false }; });
  });
  return out;
`;

function check(r, where) {
  const wrong = [];
  for (const [key, want, label] of [["s1", 0, "step 1"], ["s2", 1, "step 2"]]) {
    const m = r[key];
    if (!m || m.length !== 2) { wrong.push(where + ": " + label + " showed " + (m ? m.length : 0) + " of 2 progress markers"); continue; }
    const on = m.map((x, i) => (x.inside && x.current && x.current !== "false" ? i : -1)).filter((i) => i >= 0);
    if (on.length === 0) wrong.push(where + ": at " + label + " no progress marker carries aria-current");
    else if (on.length !== 1 || on[0] !== want) wrong.push(where + ": at " + label + " aria-current sits on marker(s) " + on.map((i) => i + 1).join(",") + ", not marker " + (want + 1));
  }
  return wrong;
}

runCase(async () => {
  const steps = [{ fake: "/api/settings/credentials*", answer: 200, body: { credentials: [] } }, { fake: "/api/file-tree/browse-filesystem*", answer: 200, body: { path: "/tmp", suggestions: [] } }, { open: "home" }, stepOf("progress", BODY)];
  const { ran, probes } = await walkAtWork(steps);
  const bySize = new Map();
  for (const p of probes.filter((q) => q.probe === "folder-failed")) bySize.set(p.width, Object.assign(bySize.get(p.width) || {}, p));
  if (bySize.size < 2) return cannotRun("the walk gave " + bySize.size + " of 2 readings (exit " + ran.status + "): " + tailOf(ran));
  const wrong = [];
  for (const r of bySize.values()) {
    const where = sizeName(r.width);
    if (r.noWizard) return cannotRun(where + ": the wizard did not open on the places:new-project event");
    if (r.noStep2) return cannotRun(where + ": Next did not lead to step 2");
    wrong.push(...check(r, where));
  }
  if (wrong.length) return broken(wrong.join("; ") + " (" + FILE + ")");
  return held("at step 1 and at step 2 exactly the current step's progress marker carried aria-current, at 1440 and 390 wide");
});
