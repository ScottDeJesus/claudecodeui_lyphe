// protects: src/modules/project-creation-wizard/GithubAuthenticationCard.tsx, src/modules/project-creation-wizard/hooks/useGithubTokens.ts
// writes: none
//
// A FAILED TOKEN READ IS NOT AN EMPTY LIST (card c-2726, the same pattern as c-2721). With GET /api/settings/credentials answered 500 the card used to show the server's error and, under it, 'No stored tokens available', with no way to try again. Browser case at 1440x900 and 390x844; the reads are answered by the walk's fake, nothing is sent or written; no model call.

import { runCase } from "../lib/case.mjs";
import { folderVerdict, failedFirstRead, stepOf, BROWSE, RAW, LISTING } from "../lib/folder_failed_read.mjs";

const RAWTOKEN = { error: "SQLITE_BUSY: database is locked" };

function check(r, where) {
  const wrong = [];
  const s = r.read;
  if (!s) return [where + ": the wizard was not read"];
  if (/No stored tokens available/i.test(s.text)) wrong.push(where + ": it says 'No stored tokens available' although the read failed");
  if (/SQLITE_BUSY|database is locked/.test(s.text)) wrong.push(where + ": it shows the server's raw text");
  if (!s.again) wrong.push(where + ": the card has no Try again press");
  else if (r.width < 700 && s.again.h < 44) wrong.push(where + ": Try again is " + s.again.w + "x" + s.again.h + " px, under the 44 px touch floor");
  return wrong;
}

const BODY = `
  const out = await begin();
  await page.evaluate(() => window.dispatchEvent(new Event('places:new-project')));
  try { await page.waitForSelector(GH, { timeout: 15000 }); } catch (e) { out.noGithub = true; return out; }
  await page.fill(GH, 'https:/' + '/github.com/zzfake/zzfake');
  await sleep(2000);
  out.read = await page.evaluate((sel) => {
    const gh = document.querySelector(sel);
    const w = gh ? gh.closest('div.fixed') : null;
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const b = w ? [...w.querySelectorAll('button')].filter((e) => vis(e) && (e.textContent || '').toLowerCase().indexOf('try again') >= 0)[0] : null;
    const r = b ? b.getBoundingClientRect() : null;
    return { text: w ? (w.innerText || '').split(String.fromCharCode(10)).join(' | ') : '', again: r ? { w: Math.round(r.width), h: Math.round(r.height) } : null };
  }, GH);
  return out;
`;

runCase(() => folderVerdict({
  steps: [{ fake: "/api/settings/credentials*", answer: 500, body: RAWTOKEN }, { open: "home" }, stepOf("tokens", BODY)],
  file: "src/modules/project-creation-wizard/GithubAuthenticationCard.tsx",
  check,
  heldWords: "a failed token read showed a Try again press and no 'No stored tokens available' and no raw error, at 1440 and 390 wide",
}));
