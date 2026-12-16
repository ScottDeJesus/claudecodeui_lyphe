// folder_presses.mjs — the walk and the verdicts the press-size cases of the folder browser share (cases/wizard/).
//   walkBody(opener)       page-side source: the browser opened (opener), its first folder row waited for, then read four times: list (as
//                          opened), afterHidden (Show hidden folders pressed), afterCreate (Create new folder pressed), newRow (a name typed)
//   FAILED_BODY            page-side source: the wizard's browser opened after a failed first read, read once as r.f
//   WIZARD_OPEN, PIN_OPEN  the openers: the wizard's Browse folders, and the Files tab's Pin a folder
//   listWrong / namesWrong / rowWrong / failedWrong (r, where, via) -> the sentences of what is wrong in that reading
// A press is measured the way a finger meets it: the length of the line through its centre, across and down, that lands on it (or on
// something inside it) by elementFromPoint, so a catch drawn past its box counts and one a neighbour covers does not. 44 px is the floor;
// the checks allow one pixel of rounding. Presses are named by place in the head (Close, then the two marks), never by their label, so
// a press that has no name yet is still found. The REAL server answers (browse reads only); a name typed in the new-folder field is
// never pressed in. Nothing is written; no model is called. Walked through lib/folder_failed_read.mjs's folderVerdict.
export const WIZARD_OPEN = String.raw`
  await openWizardBrowser(out);
  if (out.noWizard || out.noDialog) return out;
`;

export const PIN_OPEN = String.raw`
  const pin = page.getByRole('button', { name: /Pin a folder/ }).first();
  try { await pin.waitFor({ timeout: 20000 }); } catch (e) { out.noPin = true; return out; }
  await pin.click();
  try { await page.waitForSelector('h3:has-text("Select Folder")', { timeout: 10000 }); } catch (e) { out.noDialog = true; return out; }
  await sleep(1500);
`;

const READER = String.raw`
  const readPresses = () => page.evaluate(() => {
    const reach = (el) => {
      const r = el.getBoundingClientRect();
      const cx = Math.round(r.left + r.width / 2), cy = Math.round(r.top + r.height / 2);
      const run = (across) => {
        let lo = null, hi = null;
        for (let d = -60; d <= 60; d++) {
          const hit = document.elementFromPoint(across ? cx + d : cx, across ? cy : cy + d);
          if (hit && el.contains(hit)) { if (lo === null) lo = d; hi = d; }
        }
        return lo === null ? 0 : hi - lo + 1;
      };
      return { across: run(true), down: run(false) };
    };
    const info = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect(), c = reach(el);
      return { w: Math.round(r.width), h: Math.round(r.height), cw: c.across, ch: c.down, label: el.getAttribute('aria-label'), pressed: el.getAttribute('aria-pressed'), title: el.getAttribute('title'), t: (el.textContent || '').replace(/\s+/g, ' ').trim() };
    };
    const h = [...document.querySelectorAll('h3')].find((e) => /Select Folder/.test(e.textContent || ''));
    const d = h ? h.closest('div.fixed') : null;
    if (!d) return { open: false };
    const head = h.closest('div.border-b');
    const hb = head ? [...head.querySelectorAll('button')] : [];
    const all = [...d.querySelectorAll('button')];
    const byText = (re) => all.filter((b) => re.test((b.textContent || '').trim()));
    const input = d.querySelector('input[placeholder="New folder name"]');
    const row = input ? input.parentElement : null;
    const inRow = (re) => (row ? [...row.querySelectorAll('button')].find((b) => re.test((b.textContent || '').trim())) : null);
    const footer = byText(/^Cancel$/).filter((b) => !row || !row.contains(b));
    return {
      open: true, close: info(hb[0]), hidden: info(hb[1]), create: info(hb[2]), select: info(byText(/^Select$/)[0]),
      use: info(byText(/^Use this folder$/)[0]), tryAgain: info(byText(/try again/i)[0]), footCancel: info(footer[footer.length - 1]),
      field: info(input), rowCreate: info(inRow(/^Create$/)), rowCancel: info(inRow(/^Cancel$/)),
    };
  });
`;

export const walkBody = (opener) => READER + String.raw`
  const out = await begin();
` + opener + String.raw`
  let s = null;
  for (let i = 0; i < 40; i++) { s = await readPresses(); if (s.open && s.select) break; await sleep(250); }
  if (!s || !s.select) { out.noRows = true; return out; }
  out.list = s;
  const head = page.locator('h3:has-text("Select Folder")').first().locator('xpath=ancestor::div[contains(@class,"border-b")][1]').locator('button');
  await head.nth(1).click(); await sleep(400);
  out.afterHidden = await readPresses();
  await head.nth(2).click(); await sleep(400);
  out.afterCreate = await readPresses();
  await page.locator(DLG).locator('input[placeholder="New folder name"]').fill('zz-press-probe'); await sleep(300);
  out.newRow = await readPresses();
  return out;
`;

export const FAILED_BODY = READER + String.raw`
  const out = await begin();
  await openWizardBrowser(out);
  if (out.noWizard || out.noDialog) return out;
  out.f = await readPresses();
  return out;
`;

const FLOOR = 43;
const DESK_MAX = 40;
const caught = (p) => !!p && p.cw >= FLOOR && p.ch >= FLOOR;

function floors(where, items) {
  return items.filter(([, p]) => !caught(p)).map(([name, p, place]) =>
    where + ": " + name + (p ? " is caught at " + p.cw + "x" + p.ch + " px (drawn " + p.w + "x" + p.h + "), under the 44 px floor" : " was not found") + " (" + place + ")");
}

export function listWrong(r, where, via = "") {
  const L = r.list, P = via + "FolderBrowserModal.tsx", SM = P + ", Button size sm in buttonVariants.ts", DF = P + ", Button default in buttonVariants.ts";
  if (r.width < 700) {
    return floors(where, [
      ["Select on the first folder row", L.select, SM], ["Show hidden folders mark", L.hidden, P], ["Create new folder mark", L.create, P],
      ["footer Cancel", L.footCancel, DF], ["Use this folder", L.use, DF], ["head Close", L.close, P],
    ]);
  }
  return [["Select on the first folder row", L.select], ["footer Cancel", L.footCancel], ["Use this folder", L.use]]
    .filter(([, p]) => p && p.h > DESK_MAX)
    .map(([name, p]) => where + ": " + name + " is drawn " + p.w + "x" + p.h + " px at a desk, taller than " + DESK_MAX + " (only a finger may grow it) (" + P + ")");
}

export function namesWrong(r, where, via = "") {
  const P = via + "FolderBrowserModal.tsx", wrong = [];
  const H = r.list.hidden, C = r.list.create, AH = r.afterHidden.hidden, AC = r.afterCreate.create;
  const show = (p) => (p ? "aria-label " + JSON.stringify(p.label) + ", aria-pressed " + JSON.stringify(p.pressed) + ", title " + JSON.stringify(p.title) : "not found");
  if (!H || H.label !== "Show hidden folders" || H.pressed !== "false") wrong.push(where + ": the first head mark should read aria-label 'Show hidden folders' and aria-pressed false at first; it has " + show(H) + " (" + P + ")");
  if (!AH || AH.label !== "Hide hidden folders" || AH.pressed !== "true") wrong.push(where + ": after it is pressed the mark should read aria-label 'Hide hidden folders' and aria-pressed true; it has " + show(AH) + " (" + P + ")");
  if (!C || C.label !== "Create new folder" || C.pressed !== "false") wrong.push(where + ": the second head mark should read aria-label 'Create new folder' and aria-pressed false at first; it has " + show(C) + " (" + P + ")");
  if (!AC || AC.pressed !== "true" || !r.afterCreate.field) wrong.push(where + ": after it is pressed the mark should read aria-pressed true with the name field shown; it has " + show(AC) + ", field " + (r.afterCreate.field ? "shown" : "not shown") + " (" + P + ")");
  return wrong;
}

export function rowWrong(r, where) {
  const N = r.newRow, P = "FolderBrowserModal.tsx";
  if (r.width < 700) {
    return floors(where, [
      ["new-folder name field", N.field, P + ", Input h-9 in shared/ui/Input.tsx"],
      ["new-folder Create", N.rowCreate, P + ", Button size sm in buttonVariants.ts"],
      ["new-folder Cancel", N.rowCancel, P + ", Button size sm in buttonVariants.ts"],
    ]);
  }
  return ["field", "rowCreate", "rowCancel"].filter((k) => !N[k]).map((k) => where + ": the new-folder row's " + k + " was not found (" + P + ")");
}

export function failedWrong(r, where) {
  const F = r.f;
  if (!F || !F.open) return [where + ": the folder browser dialog was not found"];
  if (r.width < 700) {
    return floors(where, [
      ["head Close", F.close, "FolderBrowserModal.tsx"], ["Try again", F.tryAgain, "FolderReadFailure.tsx"],
      ["footer Cancel", F.footCancel, "FolderBrowserModal.tsx, Button default in buttonVariants.ts"],
    ]);
  }
  return F.tryAgain ? [] : [where + ": no Try again press after a failed first read (FolderReadFailure.tsx)"];
}
