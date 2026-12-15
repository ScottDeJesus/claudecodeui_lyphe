// protects: src/modules/project-creation-wizard/GithubAuthenticationCard.tsx
// writes: none
//
// THE CHOSEN GITHUB TOKEN MODE IS ANNOUNCED AND DRAWN IN ONE COLOUR (card c-2725). In the New project wizard's GitHub card the choice
// Stored Token / New Token / None (Public) was said only by the button's fill (primary for two, a second green for None) and no option
// carried aria-pressed or a radio role. Opened on places:new-project with a GitHub URL typed and GET /api/settings/credentials answered by
// the walk's fake with two tokens, each of the three is pressed in turn and read: it must sit in one radiogroup/group, each option must
// say chosen or not (aria-checked on a radio, or aria-pressed), exactly one true and the one just pressed, and the chosen option's fill
// must be the same colour for all three. Then None (Public) must still clear the selected and the new token: a token typed under New
// Token and a token picked under Stored Token are gone when None and then the mode are pressed again. Nothing is submitted, nothing is
// written; no model call. Browser case at 1440x900 and 390x844.

import { runCase, held, broken, cannotRun } from "../lib/case.mjs";
import { walkAtWork, tailOf, sizeName } from "../lib/at_work_reads.mjs";
import { SETUP, stepOf } from "../lib/folder_failed_read.mjs";

const FILE = "src/modules/project-creation-wizard/GithubAuthenticationCard.tsx";
const TOKENS = { credentials: [
  { id: 1, credential_name: "zzfake-one", credential_type: "github_token", is_active: true },
  { id: 2, credential_name: "zzfake-two", credential_type: "github_token", is_active: true },
] };

const BODY = String.raw`
  const out = await begin();
  await page.evaluate(() => window.dispatchEvent(new Event('places:new-project')));
  try { await page.waitForSelector(GH, { timeout: 15000 }); } catch (e) { out.noGithub = true; return out; }
  await page.fill(GH, 'https:/' + '/github.com/zzfake/zzfake');
  const ROOT = page.locator('div.fixed:has(' + GH + ')');
  const WORDS = { stored: /^Stored Token$/, new: /^New Token$/, none: /^None \(Public\)$/ };
  const opt = (k) => ROOT.locator('button, [role="radio"]').filter({ hasText: WORDS[k] }).first();
  try { await opt('none').waitFor({ timeout: 10000 }); } catch (e) { out.noOptions = true; return out; }
  await sleep(500);
  const read = () => page.evaluate(([gh]) => {
    const root = document.querySelector(gh).closest('div.fixed');
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const words = { stored: /^Stored Token$/, new: /^New Token$/, none: /^None \(Public\)$/ };
    const clear = (c) => !c || c === 'transparent' || /rgba\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(c);
    const fill = (e) => { for (const x of [e, ...e.querySelectorAll('*')]) { const c = getComputedStyle(x).backgroundColor; if (!clear(c)) return c; } return 'none'; };
    const res = { opts: {}, groups: [] };
    for (const k of Object.keys(words)) {
      const e = [...root.querySelectorAll('button, [role="radio"]')].filter(vis).find((x) => words[k].test((x.textContent || '').trim()));
      if (!e) { res.opts[k] = null; continue; }
      const g = e.closest('[role="radiogroup"], [role="group"]');
      res.opts[k] = { role: e.getAttribute('role') || 'button', checked: e.getAttribute('aria-checked'), pressed: e.getAttribute('aria-pressed'), fill: fill(e) };
      res.groups.push(g ? g.getAttribute('role') + '#' + [...root.querySelectorAll('[role="radiogroup"], [role="group"]')].indexOf(g) : null);
    }
    res.menu = (root.querySelector('select') || {}).value;
    const pw = root.querySelector('input[type="password"]');
    res.pw = pw ? pw.value : null;
    return res;
  }, [GH]);
  out.after = {};
  for (const k of ['stored', 'new', 'none']) { await opt(k).click(); await sleep(400); out.after[k] = await read(); }
  await opt('new').click(); await sleep(300);
  await ROOT.locator('input[type="password"]').first().fill('zzfake-ghp-typed'); await sleep(200);
  await opt('none').click(); await sleep(300);
  await opt('new').click(); await sleep(300);
  out.newAfterNone = (await read()).pw;
  await opt('stored').click(); await sleep(300);
  try { await ROOT.locator('select').first().selectOption('1'); } catch (e) { out.noMenu = true; }
  await sleep(200);
  out.menuPicked = (await read()).menu;
  await opt('none').click(); await sleep(300);
  await opt('stored').click(); await sleep(300);
  out.storedAfterNone = (await read()).menu;
  return out;
`;

// The problems of one size, as short codes: the BROKEN line is cut at 400 characters and must still name every check that failed.
function check(r, where) {
  const wrong = [];
  const word = { stored: "Stored", new: "New", none: "None" };
  const fills = [];
  const state = (o) => (o.checked !== null ? o.checked : o.pressed);
  let unlabelled = false, wrongChosen = [], oneGroup = true;
  for (const k of Object.keys(word)) {
    const s = r.after[k];
    const all = Object.values(s.opts);
    if (all.some((o) => !o)) { wrong.push("option missing after " + word[k]); continue; }
    if (all.some((o) => state(o) === null)) unlabelled = true;
    else {
      const on = Object.entries(s.opts).filter(([, o]) => state(o) === "true").map(([n]) => n);
      if (on.length !== 1 || on[0] !== k) wrongChosen.push(word[k] + "->[" + on.join(",") + "]");
    }
    fills.push(word[k] + " " + s.opts[k].fill.replace(/^rgba?\(/, "").replace(/\)$/, ""));
    if (k === "stored" && (new Set(s.groups).size !== 1 || s.groups.includes(null))) oneGroup = false;
  }
  if (unlabelled) wrong.push("options carry no aria-checked/aria-pressed");
  if (wrongChosen.length) wrong.push("chosen says " + wrongChosen.join(" "));
  if (!oneGroup) wrong.push("not one radiogroup");
  if (new Set(fills.map((f) => f.replace(/^\S+ /, ""))).size > 1) wrong.push("chosen fill differs: " + fills.join(" / "));
  if (r.newAfterNone !== "") wrong.push("None leaves the typed New token");
  if (!r.noMenu) {
    if (r.menuPicked !== "1") wrong.push("fake token not pickable (" + JSON.stringify(r.menuPicked) + ")");
    else if (r.storedAfterNone !== "") wrong.push("None leaves the picked stored token");
  }
  return wrong.map((w) => where.split(" ")[0] + ": " + w);
}

runCase(async () => {
  const steps = [{ fake: "/api/settings/credentials*", answer: 200, body: TOKENS }, { open: "home" }, stepOf("mode", BODY)];
  const { ran, probes } = await walkAtWork(steps);
  const bySize = new Map();
  for (const p of probes.filter((q) => q.probe === "folder-failed")) bySize.set(p.width, Object.assign(bySize.get(p.width) || {}, p));
  if (bySize.size < 2) return cannotRun("the walk gave " + bySize.size + " of 2 readings (exit " + ran.status + "): " + tailOf(ran));
  const wrong = [];
  for (const r of bySize.values()) {
    const where = sizeName(r.width);
    if (r.noGithub) return cannotRun(where + ": the wizard showed no GitHub URL field");
    if (r.noOptions) return cannotRun(where + ": the GitHub card showed no Stored Token / New Token / None (Public) options after two tokens were faked");
    wrong.push(...check(r, where));
  }
  if (wrong.length) return broken("GithubAuthenticationCard.tsx - " + wrong.join("; "));
  return held("the three token-mode options sat in one group, said chosen (exactly the one pressed), were one colour when chosen, and None (Public) cleared the typed and the picked token, at 1440 and 390 wide");
});
