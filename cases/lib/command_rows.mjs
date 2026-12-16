// command_rows.mjs — the walk and page-side reading the Command kit's finger-size cases share (cases/shell/command-palette-*, chat-provider-picker-*).
//   walkCommand(openBody) -> {reads}   the app "cloudcli" walked at 1440x900 and 390x844 (lib/at_work_reads.mjs); `screen` is the walk's open step (the palette's on api, the picker's on a new chat); `openBody` is the page-side text that
//                                      opens the list and returns when its rows are on screen; every reading carries probe 'command-rows'
//   TOUCH_MIN / FIELD_MIN  the house's floors: a row 44 px tall (the touch law, INV-10275) and a field 16 px (under it iOS zooms on focus)
// Nothing is written and no model is called: the screen is opened, the palette or picker is opened and only read.
import { cannotRun } from "./case.mjs";
import { walkAtWork, tailOf } from "./at_work_reads.mjs";

export const TOUCH_MIN = 44;
export const FIELD_MIN = 16;

const READ = `
  const readRows = (rootSel) => page.evaluate((rootSel) => {
    const root = document.querySelector(rootSel) || document;
    const rows = [...root.querySelectorAll('[cmdk-item]')].map((e) => {
      const b = e.getBoundingClientRect();
      const g = e.closest('[cmdk-group]');
      const h = g ? g.querySelector('[cmdk-group-heading]') : null;
      return { h: Math.round(b.height * 10) / 10, w: Math.round(b.width), group: h ? (h.textContent || '').trim() : '', text: (e.textContent || '').trim().slice(0, 30) };
    }).filter((r) => r.h > 0);
    const input = root.querySelector('[cmdk-input]');
    return { rows, field: input ? parseFloat(getComputedStyle(input).fontSize) : null, fieldH: input ? Math.round(input.getBoundingClientRect().height) : null };
  }, rootSel);
`;

export async function walkCommand(openBody, screen) {
  const run = "async ({page}) => {" + READ + "const out = { probe: 'command-rows', width: await page.evaluate(() => innerWidth) };" + openBody + "}";
  const { ran, probes } = await walkAtWork([screen, { step: "command-rows", run }]);
  const reads = probes.filter((p) => p.probe === "command-rows");
  if (reads.length < 2) return { fail: cannotRun("the walk gave " + reads.length + " of 2 readings (exit " + ran.status + "): " + tailOf(ran)) };
  return { reads };
}
