// folder_rows_stay.mjs — the readings and the verdicts the folder browser's stay-put cases share (cases/wizard/): the pressed row, the dialog and the scroll must not move.
//   GEOM        page-side source: geom(name) -> {open, rows, rowTop, dlgTop, dlgHeight, scrollTop, scrolls, pressable} of the folder row named `name`; scrollPick() scrolls the list and names a row in view
//   LONG        a 40-folder listing (zzfake-00 .. zzfake-39) so the list scrolls
//   stayedPut(before, after, where, what) -> the sentences of what moved
// The reads are answered by the walk's fake (a status the browser invents), so no folder is touched and nothing is written.
export { folderVerdict, stepOf, BROWSE, RAW, LISTING } from "./folder_failed_read.mjs";

export const LONG = {
  path: "/tmp",
  suggestions: Array.from({ length: 40 }, (_, i) => { const n = "zzfake-" + String(i).padStart(2, "0"); return { name: n, path: "/tmp/" + n, type: "directory" }; }),
};

export const GEOM = String.raw`
  const geom = (name) => page.evaluate((name) => {
    const round = (n) => Math.round(n * 10) / 10;
    const h = [...document.querySelectorAll('h3')].find((e) => /Select Folder/.test(e.textContent || ''));
    if (!h) return { open: false };
    const dlg = h.closest('[role="dialog"]') || h.closest('div.fixed');
    const rows = [...dlg.querySelectorAll('button')].filter((b) => /zzfake-/.test(b.textContent || ''));
    const row = rows.find((b) => (b.textContent || '').indexOf(name) >= 0);
    let sc = null;
    for (let e = row ? row.parentElement : null; e && e !== dlg.parentElement; e = e.parentElement) {
      const o = getComputedStyle(e).overflowY;
      if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight) { sc = e; break; }
    }
    const d = dlg.getBoundingClientRect();
    const out = { open: true, tag: dlg.getAttribute('role') || dlg.tagName, rows: rows.length, rowTop: row ? round(row.getBoundingClientRect().top) : null, dlgTop: round(d.top), dlgHeight: round(d.height), scrollTop: sc ? Math.round(sc.scrollTop) : null, scrolls: !!sc };
    if (row) {
      const r = row.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      let none = false;
      for (let e = row; e; e = e.parentElement) if (getComputedStyle(e).pointerEvents === 'none') none = true;
      out.pressable = !(row.disabled || row.getAttribute('aria-disabled') === 'true' || none || !hit || !(hit === row || row.contains(hit)));
    }
    return out;
  }, name);
  const scrollPick = () => page.evaluate(() => {
    const h = [...document.querySelectorAll('h3')].find((e) => /Select Folder/.test(e.textContent || ''));
    if (!h) return null;
    const dlg = h.closest('[role="dialog"]') || h.closest('div.fixed');
    const rows = [...dlg.querySelectorAll('button')].filter((b) => /zzfake-/.test(b.textContent || ''));
    let sc = null;
    for (let e = rows[0] ? rows[0].parentElement : null; e && e !== dlg.parentElement; e = e.parentElement) {
      const o = getComputedStyle(e).overflowY;
      if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight) { sc = e; break; }
    }
    if (!sc) return null;
    sc.scrollTop = 400;
    const s = sc.getBoundingClientRect();
    const inView = rows.filter((b) => { const r = b.getBoundingClientRect(); return r.top >= s.top + 8 && r.bottom <= s.bottom - 8; });
    const pick = inView[1] || inView[0];
    return pick ? (pick.textContent || '').trim() : null;
  });
`;

const near = (a, b) => Math.abs(a - b) <= 1;

export function stayedPut(b, a, where, what) {
  if (!b || !a) return [where + ": the folder browser was not read before and after"];
  if (!a.open) return [where + ": the dialog was gone " + what];
  const wrong = [];
  if (a.rowTop === null) wrong.push(where + ": the pressed folder's row is not drawn " + what + " (" + a.rows + " folder rows drawn)");
  else if (!near(a.rowTop, b.rowTop)) wrong.push(where + ": the pressed folder's row moved from " + b.rowTop + " to " + a.rowTop + " px " + what);
  if (!near(a.dlgHeight, b.dlgHeight)) wrong.push(where + ": the dialog went from " + b.dlgHeight + " to " + a.dlgHeight + " px high " + what);
  if (!near(a.dlgTop, b.dlgTop)) wrong.push(where + ": the dialog's top moved from " + b.dlgTop + " to " + a.dlgTop + " px " + what);
  return wrong;
}