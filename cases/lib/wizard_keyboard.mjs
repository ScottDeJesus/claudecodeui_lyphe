// wizard_keyboard.mjs — the walk and the verdict the New project wizard's keyboard, label and folder-browser dialog cases share (cases/wizard/).
//   readings(steps)            -> {byWidth} the readings of one walk merged per size, or {cannot} saying why none could be taken
//   verdict(r, check, held)    -> the case's verdict: check(reading) names what is wrong at one size (each sentence starting with the file that fails)
// The app "cloudcli" is walked at 1440x900 and 390x844 (lib/at_work_reads.mjs). The wizard opens on the window event places:new-project and is
// only opened, never submitted. The folder read and the stored-token read are answered by the walk's fake (a status the browser invents,
// nothing sent to the server), so no folder is touched and nothing is written. Every step returns an object carrying probe 'wizard-kbd'.
import { held, broken, cannotRun } from "./case.mjs";
import { walkAtWork, tailOf, sizeName } from "./at_work_reads.mjs";

export const BROWSE = "/api/file-tree/browse-filesystem*";
export const CREDENTIALS = "/api/settings/credentials*";
export const LISTING = { path: "/tmp", suggestions: [{ name: "zzfake-one", path: "/tmp/zzfake-one", type: "directory" }] };
export const TWO_TOKENS = { credentials: [
  { id: 1, credential_name: "zzfake-one", credential_type: "github_token", is_active: true },
  { id: 2, credential_name: "zzfake-two", credential_type: "github_token", is_active: true },
] };
export const NO_TOKENS = { credentials: [] };

export const SETUP = String.raw`
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const INPUT = 'input[placeholder="/path/to/project/workspace"]';
  const GH = 'input[placeholder="https://github.com/username/repository"]';
  const begin = async () => ({ probe: 'wizard-kbd', width: await page.evaluate(() => innerWidth) });
  const snap = (kind) => page.evaluate((kind) => {
    let root = null;
    if (kind === 'wiz') {
      const i = document.querySelector('input[placeholder="/path/to/project/workspace"]');
      root = i ? (i.closest('[role=dialog],[role=alertdialog]') || i.closest('div.fixed')) : null;
    } else {
      const h = [...document.querySelectorAll('h3')].find((e) => (e.textContent || '').indexOf('Select Folder') >= 0);
      root = h ? (h.closest('[role=dialog],[role=alertdialog]') || h.closest('div.fixed')) : null;
    }
    const a = document.activeElement;
    let name = '';
    if (root) {
      const ids = (root.getAttribute('aria-labelledby') || '').split(' ').filter(Boolean);
      name = ids.length ? ids.map((id) => { const e = document.getElementById(id); return e ? (e.textContent || '').trim() : ''; }).join(' ').trim() : (root.getAttribute('aria-label') || '').trim();
    }
    return {
      open: !!root, role: root ? root.getAttribute('role') : null, name,
      inside: !!(root && a && root.contains(a)),
      active: a ? a.tagName + ' ' + ((a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 24)) : null,
    };
  }, kind);
  const labelsRead = () => page.evaluate(() => {
    const g = document.querySelector('input[placeholder="https://github.com/username/repository"]');
    const root = g ? (g.closest('[role=dialog],[role=alertdialog]') || g.closest('div.fixed')) : null;
    if (!root) return null;
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const labels = [...root.querySelectorAll('label')].filter(vis).map((l) => ({ t: (l.textContent || '').trim().slice(0, 40), tied: !!l.control }));
    const fields = [...root.querySelectorAll('input, select, textarea')]
      .filter((e) => vis(e) && ['hidden', 'checkbox', 'radio', 'button', 'submit'].indexOf(e.type) < 0)
      .map((f) => ({ ph: f.getAttribute('placeholder') || '', tag: f.tagName.toLowerCase() + (f.tagName !== 'SELECT' ? ':' + f.type : ''), named: !!f.labels && f.labels.length > 0 }));
    return { labels, fields };
  });
`;

export const stepOf = (name, body) => ({ step: name, run: "async ({page}) => {" + SETUP + body + "}" });

export async function readings(steps) {
  const { ran, probes } = await walkAtWork(steps);
  const byWidth = new Map();
  for (const p of probes.filter((q) => q.probe === "wizard-kbd")) byWidth.set(p.width, Object.assign(byWidth.get(p.width) || {}, p));
  if (byWidth.size < 2) return { cannot: "the walk gave " + byWidth.size + " of 2 readings (exit " + ran.status + "): " + tailOf(ran) };
  return { byWidth };
}

const CANNOT = { noWizard: "the wizard did not open on the places:new-project event", noTrigger: "no press on the page could take focus before the wizard opened",
  noDialog: "the Select Folder browser did not open", noSelect: "no stored-token menu showed after two tokens were faked", noPassword: "no token field showed" };

export function verdict(r, check, heldWords) {
  if (r.cannot) return cannotRun(r.cannot);
  const seen = new Map();
  for (const [width, reading] of r.byWidth) {
    const where = sizeName(width);
    for (const [flag, why] of Object.entries(CANNOT)) if (reading[flag]) return cannotRun(where + ": " + why);
    for (const s of check(reading)) seen.set(s, [...(seen.get(s) || []), width < 700 ? "390" : "1440"]);
  }
  if (seen.size) return broken([...seen].map(([s, w]) => s + (w.length < 2 ? " @" + w[0] : "")).join("; "));
  return held(heldWords);
}
