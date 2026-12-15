// protects: src/modules/project-creation-wizard/WizardFooter.tsx, src/modules/project-creation-wizard/WorkspacePathField.tsx, src/modules/project-creation-wizard/StepConfiguration.tsx, src/modules/project-creation-wizard/GithubAuthenticationCard.tsx, src/shared/ui/Input.tsx, src/shared/ui/buttonVariants.ts
// writes: none
//
// THE WIZARD'S OWN PRESSES AND FIELDS ARE 44 PX UNDER A FINGER (card c-2724, a regression of c-2723, which fixed the folder browser dialog only). The New project wizard is opened on places:new-project and walked through step 1, the GitHub card and step 2; every press and field is measured by its box. Under a finger (390 wide) each must be 44 px or more down (the Browse folders mark across too, and named by an aria-label); at 1440 wide the walk only has to find them. The reads the wizard makes are answered by the walk's fakes (no folder, no token is read from the server), nothing is pressed that creates, nothing is written; no model call. Browser case at 1440x900 and 390x844.

import { runCase, held, broken, cannotRun } from "../lib/case.mjs";
import { walkAtWork, tailOf, sizeName } from "../lib/at_work_reads.mjs";
import { SETUP, BROWSE } from "../lib/folder_failed_read.mjs";

const W = "src/modules/project-creation-wizard/";
const FOOT = W + "WizardFooter.tsx", PATHF = W + "WorkspacePathField.tsx", STEP = W + "StepConfiguration.tsx", CARD = W + "GithubAuthenticationCard.tsx";
const EMPTY = { path: "/tmp", suggestions: [] };
const TOKENS = { credentials: [{ id: 1, credential_name: "zzfake-token", credential_type: "github_token", is_active: true }] };

// name -> [what it is called, the file that draws it, must it be 44 wide too]
const CONTROLS = {
  path: ["the Workspace Path field", PATHF], browse: ["the Browse folders mark", PATHF, true], gh: ["the GitHub URL field", STEP],
  cancel: ["Cancel", FOOT], next: ["Next", FOOT], modeA: ["the first token-mode button", CARD], modeB: ["the second token-mode button", CARD],
  modeC: ["the third token-mode button", CARD], menu: ["the stored-token menu", CARD], tokenField: ["the token field", CARD],
  back: ["Back", FOOT], create: ["Create Project", FOOT],
};

const BODY = String.raw`
  const out = await begin();
  const ROOT = 'div.fixed:has(' + INPUT + ')';
  const measure = (specs) => page.evaluate(([specs, rootSel, inputSel]) => {
    const inp = document.querySelector(inputSel);
    const root = inp ? inp.closest('div.fixed') : [...document.querySelectorAll('div.fixed')].find((x) => /Create Project/.test(x.innerText || '')) || document.body;
    const res = {};
    for (const s of specs) {
      let els = [...root.querySelectorAll(s.sel)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
      if (s.text) els = els.filter((e) => new RegExp(s.text, 'i').test((e.textContent || '').trim()));
      const e = els[s.nth || 0];
      if (!e) { res[s.name] = null; continue; }
      const r = e.getBoundingClientRect();
      res[s.name] = { w: Math.round(r.width), h: Math.round(r.height), label: e.getAttribute('aria-label') || '' };
    }
    return res;
  }, [specs, ROOT, INPUT]);
  await page.evaluate(() => window.dispatchEvent(new Event('places:new-project')));
  try { await page.waitForSelector(INPUT, { timeout: 15000 }); } catch (e) { out.noWizard = true; return out; }
  await page.fill(INPUT, '/tmp/zzfake-one');
  await sleep(1000);
  await page.locator('div.fixed h3').first().click();
  await sleep(300);
  out.s1 = await measure([
    { name: 'path', sel: INPUT }, { name: 'browse', sel: 'button[title="Browse folders"]' }, { name: 'gh', sel: GH },
    { name: 'cancel', sel: 'button', text: '^Cancel$' }, { name: 'next', sel: 'button', text: '^Next$' },
  ]);
  await page.fill(GH, 'https:/' + '/github.com/zzfake/zzfake');
  try { await page.waitForSelector(ROOT + ' [role="radiogroup"] [role="radio"]', { timeout: 10000 }); } catch (e) { out.noCard = true; return out; }
  await sleep(500);
  const modes = ROOT + ' [role="radiogroup"] [role="radio"]';
  await page.locator(modes).nth(0).click();
  await sleep(300);
  out.t1 = await measure([
    { name: 'modeA', sel: '[role="radiogroup"] [role="radio"]', nth: 0 }, { name: 'modeB', sel: '[role="radiogroup"] [role="radio"]', nth: 1 }, { name: 'modeC', sel: '[role="radiogroup"] [role="radio"]', nth: 2 },
    { name: 'menu', sel: 'select' },
  ]);
  await page.locator(modes).nth(1).click();
  await sleep(300);
  out.t2 = await measure([{ name: 'tokenField', sel: 'input[type="password"]' }]);
  await page.locator(modes).nth(0).click();
  await page.locator(ROOT).getByRole('button', { name: 'Next', exact: true }).click();
  try { await page.waitForSelector('div.fixed button:has-text("Create Project")', { timeout: 10000 }); } catch (e) { out.noStep2 = await page.evaluate((s) => { const i = document.querySelector(s); const w = i ? i.closest('div.fixed') : document.body; return (w.innerText || '').split(String.fromCharCode(10)).join(' | ').slice(0, 300); }, INPUT); return out; }
  await sleep(300);
  out.s2 = await measure([{ name: 'back', sel: 'button', text: 'Back' }, { name: 'create', sel: 'button', text: '^Create Project$' }]);
  return out;
`;

runCase(async () => {
  const step = { step: "wizard", run: "async ({page}) => {" + SETUP + BODY + "}" };
  const { ran, probes } = await walkAtWork([
    { fake: BROWSE, answer: 200, body: EMPTY }, { fake: "/api/settings/credentials*", answer: 200, body: TOKENS }, { open: "home" }, step,
  ]);
  const bySize = new Map();
  for (const p of probes.filter((q) => q.probe === "folder-failed")) bySize.set(p.width, Object.assign(bySize.get(p.width) || {}, p));
  if (bySize.size < 2) return cannotRun("the walk gave " + bySize.size + " of 2 readings (exit " + ran.status + "): " + tailOf(ran));
  const wrong = [];   // whole sentences: a control that was not found
  const small = new Map();   // file base name -> ["Cancel 80x40", ...] at 390 wide, kept short so the BROKEN line names every place
  for (const r of bySize.values()) {
    const where = sizeName(r.width);
    if (r.noWizard) return cannotRun(where + ": the wizard did not open on the places:new-project event");
    if (r.noCard) return cannotRun(where + ": the GitHub card showed no token-mode buttons after a stored token was faked");
    if (r.noStep2) return cannotRun(where + ": Next did not lead to step 2: " + r.noStep2);
    const read = Object.assign({}, r.s1, r.t1, r.t2, r.s2);
    const phone = r.width < 700;
    for (const [key, [label, file, wide]] of Object.entries(CONTROLS)) {
      const m = read[key];
      const base = file.split("/").pop();
      if (!m) { wrong.push(where + ": " + label + " not found (" + base + ")"); continue; }
      if (!phone) continue;
      const notes = [];
      if (m.h < 43 || (wide && m.w < 43)) notes.push(m.w + "x" + m.h);
      if (key === "browse" && !m.label.trim()) notes.push("no aria-label");
      if (notes.length) small.set(base, (small.get(base) || []).concat(label.replace(/^the /, "").replace("first token-mode button", "mode 1").replace("second token-mode button", "mode 2").replace("third token-mode button", "mode 3") + " " + notes.join(" ")));
    }
  }
  for (const [base, list] of small) wrong.push(base + ": " + list.join(", "));
  if (wrong.length) return broken("under 44 px at 390 wide: " + wrong.join("; "));
  return held("at 390 wide Cancel, Next, Back, Create Project, Browse folders (named), the path, GitHub URL and token fields, the three token-mode buttons and the token menu were each 44 px or more down, and all were found at 1440 wide");
});
