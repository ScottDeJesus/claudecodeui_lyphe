// protects: src/modules/project-creation-wizard/StepConfiguration.tsx, src/modules/project-creation-wizard/GithubAuthenticationCard.tsx, src/modules/project-creation-wizard/WorkspacePathField.tsx
// writes: none
//
// EVERY LABEL IN THE NEW PROJECT WIZARD IS TIED TO ITS FIELD (card c-2728). The wizard's labels were bare <label> tags with no htmlFor and no
// wrapped field, so a press on a label focused nothing and a screen reader read the fields unnamed. Walked twice at each size, with the wizard
// opened on places:new-project and a GitHub URL typed: once with GET /api/settings/credentials answered by the walk's fake with two tokens
// (the stored-token menu read, then New Token pressed and the new token field read) and once with none (the public optional token field).
// Every visible label must have a control (label.control), and every visible input and menu must have a label (field.labels). The failing
// labels and fields are named under the file that draws them. Nothing is submitted, nothing is written; no model call.

import { runCase, held, broken, cannotRun } from "../lib/case.mjs";
import { readings, stepOf, CREDENTIALS, TWO_TOKENS, NO_TOKENS, BROWSE } from "../lib/wizard_keyboard.mjs";

const OPEN = String.raw`
  const out = await begin();
  await page.evaluate(() => window.dispatchEvent(new Event('places:new-project')));
  try { await page.waitForSelector(GH, { timeout: 15000 }); } catch (e) { out.noWizard = true; return out; }
  await page.fill(GH, 'https:/' + '/github.com/zzfake/zzfake');
  const wait = (css) => page.waitForFunction(([gh, css]) => {
    const g = document.querySelector(gh);
    const r = g && (g.closest('[role=dialog],[role=alertdialog]') || g.closest('div.fixed'));
    return !!(r && [...r.querySelectorAll(css)].some((e) => e.getBoundingClientRect().width > 0));
  }, [GH, css], { timeout: 10000 });
`;
const TOKENS = OPEN + String.raw`
  try { await wait('select'); } catch (e) { out.noSelect = true; return out; }
  await sleep(300);
  out.stored = await labelsRead();
  await page.locator('button, [role="radio"]').filter({ hasText: /^New Token$/ }).first().click();
  try { await wait('input[type="password"]'); } catch (e) { out.noPassword = true; return out; }
  await sleep(300);
  out.newTok = await labelsRead();
  return out;
`;
const PUBLIC = OPEN + String.raw`
  try { await wait('input[type="password"]'); } catch (e) { out.noPassword = true; return out; }
  await sleep(300);
  out.pub = await labelsRead();
  return out;
`;

const where = (ph, tag) => (ph.indexOf("/path/to") >= 0 ? "StepConfiguration+WorkspacePathField" : ph.indexOf("github.com/username") >= 0 ? "StepConfiguration" : "GithubAuthenticationCard");
const whereLabel = (t) => (/token/i.test(t) ? "GithubAuthenticationCard" : /github/i.test(t) ? "StepConfiguration" : "StepConfiguration+WorkspacePathField");

function check(r) {
  const by = new Map();
  const note = (file, kind, what) => { const m = by.get(file) || { labels: new Set(), fields: new Set() }; m[kind].add(what); by.set(file, m); };
  let seen = 0;
  for (const k of ["stored", "newTok", "pub"]) {
    const s = r[k];
    if (!s) continue;
    seen += s.labels.length;
    for (const l of s.labels) if (!l.tied) note(whereLabel(l.t), "labels", JSON.stringify(l.t.slice(0, 22)));
    for (const f of s.fields) if (!f.named) note(where(f.ph, f.tag), "fields", f.ph ? "the " + f.ph.slice(0, 18) + " field" : f.tag);
  }
  const w = [];
  if (!seen) w.push("StepConfiguration: the wizard draws no label at all");
  for (const [file, m] of by) w.push(file + ": " + [m.labels.size ? "label " + [...m.labels].join(", ") + " tied to no field" : "", m.fields.size ? [...m.fields].join(", ") + " has no label" : ""].filter(Boolean).join("; "));
  return w;
}

runCase(async () => {
  const fake = (body) => [{ fake: BROWSE, answer: 200, body: { path: "/tmp", suggestions: [] } }, { fake: CREDENTIALS, answer: 200, body }, { open: "home" }];
  const a = await readings([...fake(TWO_TOKENS), stepOf("labels", TOKENS)]);
  if (a.cannot) return cannotRun(a.cannot);
  const b = await readings([...fake(NO_TOKENS), stepOf("labels-public", PUBLIC)]);
  if (b.cannot) return cannotRun(b.cannot);
  const wrong = new Map();
  for (const m of [a.byWidth, b.byWidth]) {
    for (const [width, r] of m) {
      for (const flag of ["noWizard", "noSelect", "noPassword"]) if (r[flag]) return cannotRun((width < 700 ? "390 wide" : "1440 wide") + ": " + flag + " (the wizard or the token field did not show)");
      for (const s of check(r)) wrong.set(s, [...(wrong.get(s) || []), width]);
    }
  }
  if (wrong.size) return broken([...wrong.keys()].join("; "));
  return held("every visible label in the wizard (path, GitHub URL, stored-token menu, new token, public optional token) had a field and every field a label, at 1440 and 390 wide");
});
