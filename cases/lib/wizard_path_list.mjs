// wizard_path_list.mjs — the walk and the verdict the New project wizard's folder-list cases share (cases/wizard/).
//   wizardVerdict(body, check, heldWords) -> the case's verdict
// The app "cloudcli" is walked at 1440x900 and 390x844 (lib/at_work_reads.mjs) with GET /api/file-tree/browse-filesystem* answered by the
// walk's fake with two made-up folders (/tmp/zzfake-one, /tmp/zzfake-two), so the list is the same on every box and no folder is touched.
// The wizard opens on the window event places:new-project; the Workspace Path input is filled with /tmp/zzfake. `body` is the page-side
// scenario (it starts with `const out = await begin();`); every reading it returns carries probe 'wizard-list'. `check(r, where)` answers
// the sentences of what is wrong at one size; none means held. Nothing is written: the wizard is only opened, never submitted.
import { held, broken, cannotRun } from "./case.mjs";
import { walkAtWork, tailOf, sizeName } from "./at_work_reads.mjs";

export const FILE = "src/modules/project-creation-wizard/WorkspacePathField.tsx";
export const TYPED = "/tmp/zzfake";
const SUGGESTIONS = {
  path: "/tmp",
  suggestions: [
    { name: "zzfake-one", path: "/tmp/zzfake-one", type: "directory" },
    { name: "zzfake-two", path: "/tmp/zzfake-two", type: "directory" },
  ],
};

const SETUP = `
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const INPUT = 'input[placeholder="/path/to/project/workspace"]';
  const GH = 'input[placeholder="https://github.com/username/repository"]';
  const TITLE = 'div.fixed h3';
  const ROW = '[role=option], button';
  const read = () => page.evaluate((sel) => {
    const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
    const rows = [...document.querySelectorAll('button,[role=option]')].filter((e) => (e.textContent || '').indexOf('zzfake-') >= 0 && vis(e));
    const input = document.querySelector(sel.INPUT);
    const gh = document.querySelector(sel.GH);
    const box = gh ? gh.getBoundingClientRect() : null;
    const hit = box ? document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) : null;
    const first = rows[0] || null;
    const list = first ? (first.closest('[role=listbox]') || first.parentElement) : null;
    return {
      open: rows.length > 0, rows: rows.length,
      hitIsGithub: !!gh && hit === gh, hitWords: hit && hit !== gh ? (hit.textContent || '').trim().slice(0, 40) : null,
      value: input ? input.value : null,
      wizard: !!document.querySelector(sel.TITLE),
      expanded: input ? input.getAttribute('aria-expanded') : null,
      controls: input ? input.getAttribute('aria-controls') : null,
      listRole: list ? list.getAttribute('role') : null, listId: list ? list.id : null,
      rowRoles: rows.map((e) => e.getAttribute('role')),
      activeIsGithub: !!gh && document.activeElement === gh,
    };
  }, { INPUT, GH, TITLE });
  const settle = async (ms) => { const end = Date.now() + (ms || 1500); let s = await read(); while (s.open && Date.now() < end) { await sleep(100); s = await read(); } return s; };
  const waitOpen = async () => { for (let i = 0; i < 40; i++) { const s = await read(); if (s.open) return s; await sleep(100); } return null; };
  const begin = async () => {
    const out = { probe: 'wizard-list', width: await page.evaluate(() => innerWidth) };
    await page.evaluate(() => window.dispatchEvent(new Event('places:new-project')));
    try { await page.waitForSelector(INPUT, { timeout: 15000 }); } catch (e) { out.noWizard = true; return out; }
    await page.fill(INPUT, '/tmp/zzfake');
    out.opened = await waitOpen();
    if (!out.opened) out.noList = true;
    return out;
  };
`;

export async function wizardVerdict(body, check, heldWords) {
  const run = "async ({page}) => {" + SETUP + body + "}";
  const steps = [{ fake: "/api/file-tree/browse-filesystem*", answer: 200, body: SUGGESTIONS }, { open: "home" }, { step: "wizard", run }];
  const { ran, probes } = await walkAtWork(steps);
  const reads = probes.filter((p) => p.probe === "wizard-list");
  if (reads.length < 2) return cannotRun("the walk gave " + reads.length + " of 2 readings (exit " + ran.status + "): " + tailOf(ran));
  const wrong = [];
  for (const r of reads) {
    const where = sizeName(r.width);
    if (r.noWizard) return cannotRun(where + ": the wizard did not open on the places:new-project event");
    if (r.noList) return cannotRun(where + ": no folder list showed for " + TYPED + " (the walk's fake did not take, or the list never opened)");
    if (r.noReopen) return cannotRun(where + ": the list did not show again after typing a second time");
    wrong.push(...check(r, where));
  }
  if (wrong.length) return broken(wrong.join("; ") + " (" + FILE + ")");
  return held(heldWords);
}

export const covered = (s) => (s.hitIsGithub ? null : "the GitHub URL field's centre answers " + (s.hitWords ? "'" + s.hitWords + "'" : "something else"));