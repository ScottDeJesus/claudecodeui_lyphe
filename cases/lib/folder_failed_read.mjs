// folder_failed_read.mjs — the walk and the verdict the failed-read cases of the folder browser and the wizard's token card share (cases/wizard/).
//   folderVerdict({steps, file, check, heldWords}) -> the case's verdict
//   openWizardBrowser   page-side source: the wizard opened on places:new-project, Browse folders pressed, the dialog read
//   failedFirstRead(r, where) -> the sentences of what is wrong in a folder-browser read taken after its first read failed
// The app "cloudcli" is walked at 1440x900 and 390x844 (lib/at_work_reads.mjs). The reads the case names are answered by the walk's fake (a status
// the browser invents, nothing sent to the server), so no folder is touched and nothing is written. Every step returns an object carrying
// probe 'folder-failed'; the objects of one size are merged, so a case may read before and after a second fake.
import { held, broken, cannotRun } from "./case.mjs";
import { walkAtWork, tailOf, sizeName, failedWords } from "./at_work_reads.mjs";

export const BROWSE = "/api/file-tree/browse-filesystem*";
export const RAW = { error: "EACCES: permission denied, scandir" };
export const LISTING = {
  path: "/tmp",
  suggestions: [
    { name: "zzfake-one", path: "/tmp/zzfake-one", type: "directory" },
    { name: "zzfake-two", path: "/tmp/zzfake-two", type: "directory" },
  ],
};

export const SETUP = String.raw`
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const INPUT = 'input[placeholder="/path/to/project/workspace"]';
  const GH = 'input[placeholder="https://github.com/username/repository"]';
  const DLG = 'div.fixed:has(h3:has-text("Select Folder"))';
  const readDialog = () => page.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
    const h = [...document.querySelectorAll('h3')].find((e) => /Select Folder/.test(e.textContent || ''));
    const d = h ? h.closest('div.fixed') : null;
    if (!d) return { open: false };
    const buttons = [...d.querySelectorAll('button')].filter(vis).map((b) => {
      const r = b.getBoundingClientRect();
      return { t: (b.textContent || '').replace(/[ ]+/g, ' ').trim(), disabled: !!b.disabled || b.getAttribute('aria-disabled') === 'true', w: Math.round(r.width), h: Math.round(r.height) };
    });
    return {
      open: true, text: (d.innerText || '').replace(/[ ]*[\n]+[ ]*/g, ' | ').trim(), buttons,
      code: [...d.querySelectorAll('code')].filter(vis).map((e) => (e.textContent || '').trim()),
      rows: buttons.filter((b) => b.t.indexOf('zzfake-') >= 0).map((b) => b.t),
    };
  });
  const openWizardBrowser = async (out) => {
    await page.evaluate(() => window.dispatchEvent(new Event('places:new-project')));
    try { await page.waitForSelector(INPUT, { timeout: 15000 }); } catch (e) { out.noWizard = true; return out; }
    await page.locator('button[title="Browse folders"]').first().click();
    try { await page.waitForSelector('h3:has-text("Select Folder")', { timeout: 10000 }); } catch (e) { out.noDialog = true; return out; }
    await sleep(1500);
    return out;
  };
  const begin = async () => ({ probe: 'folder-failed', width: await page.evaluate(() => innerWidth) });
`;

export const stepOf = (name, body) => ({ step: name, run: "async ({page}) => {" + SETUP + body + "}" });

const has = (list, re) => list.find((b) => re.test(b.t));

export function failedFirstRead(r, where) {
  const wrong = [];
  const s = r.read;
  if (!s || !s.open) return [where + ": the folder browser dialog was not found"];
  if (/No subfolders found/i.test(s.text)) wrong.push(where + ": it says 'No subfolders found' about a folder that was never read");
  if (/EACCES|scandir/.test(s.text)) wrong.push(where + ": it shows the server's raw text (" + JSON.stringify(s.text.slice(0, 120)) + ")");
  else if (!failedWords(s.text)) wrong.push(where + ": it does not say in plain words that the folders could not be read (" + JSON.stringify(s.text.slice(0, 120)) + ")");
  const again = has(s.buttons, /try again/i);
  if (!again) wrong.push(where + ": there is no Try again press (buttons: " + JSON.stringify(s.buttons.map((b) => b.t)) + ")");
  else if (r.width < 700 && again.h < 44) wrong.push(where + ": Try again is " + again.w + "x" + again.h + " px, under the 44 px touch floor");
  const use = has(s.buttons, /use this folder/i);
  if (use && !use.disabled) wrong.push(where + ": 'Use this folder' is offered and enabled, and would hand back " + JSON.stringify(s.code[0] || "~"));
  if (s.code.some((c) => c === "~")) wrong.push(where + ": the Path row still shows ~ although nothing was read");
  return wrong;
}

export async function folderVerdict({ steps, file, check, heldWords }) {
  const { ran, probes } = await walkAtWork(steps);
  const bySize = new Map();
  for (const p of probes.filter((q) => q.probe === "folder-failed")) bySize.set(p.width, Object.assign(bySize.get(p.width) || {}, p));
  if (bySize.size < 2) return cannotRun("the walk gave " + bySize.size + " of 2 readings (exit " + ran.status + "): " + tailOf(ran));
  const wrong = [];
  for (const r of bySize.values()) {
    const where = sizeName(r.width);
    if (r.noWizard) return cannotRun(where + ": the wizard did not open on the places:new-project event");
    if (r.noDialog) return cannotRun(where + ": the Select Folder dialog did not open");
    if (r.noPin) return cannotRun(where + ": the Files tab showed no Pin a folder press");
    if (r.noGithub) return cannotRun(where + ": the wizard showed no GitHub URL field");
    if (r.noRows) return cannotRun(where + ": the folder browser showed no folder row (and so no Select press) to measure");
    wrong.push(...check(r, where));
  }
  if (wrong.length) return broken(wrong.join("; ") + " (" + file + ")");
  return held(heldWords);
}
