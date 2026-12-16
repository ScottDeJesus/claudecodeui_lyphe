// protects: src/shared/ui/Command.tsx, src/modules/command-palette/CommandPalette.tsx, src/modules/command-palette/PaletteSwitcherGroup.tsx
// writes: none
//
// THE COMMAND PALETTE'S ROWS AND FIELD ARE FINGER SIZE ON A PHONE (card c-2748). Ctrl+K on the API screen opens the palette; every row it draws
// (the Applications group from PaletteSwitcherGroup.tsx, every other group from CommandPalette.tsx) is measured, and the search field's computed
// font size read. At 390 wide a row under 44 px, or a field under 16 px (iOS zooms the page on focus under it), is broken; at 1440 wide the rows
// must still be under 44 px and the field still 14 px, since the finger size is only the touch law's (the `finger:` variant). Before the cure
// the phone's rows measured 32 px and the field 14 px. No model call, nothing written.

import { runCase, held, broken, cannotRun } from "../lib/case.mjs";
import { walkCommand, TOUCH_MIN, FIELD_MIN } from "../lib/command_rows.mjs";

const OPEN = `
  await page.waitForTimeout(1500);
  await page.keyboard.press('Control+k');
  try { await page.waitForSelector('[cmdk-item]', { timeout: 15000 }); } catch (e) { out.noPalette = true; return out; }
  await page.waitForTimeout(500);
  Object.assign(out, await readRows(null));
  return out;
`;

const KIT = "src/shared/ui/Command.tsx";
const APPS = "src/modules/command-palette/PaletteSwitcherGroup.tsx";
const GROUPS = "src/modules/command-palette/CommandPalette.tsx";

runCase(async () => {
  const { reads, fail } = await walkCommand(OPEN, { open: "api" });
  if (fail) return fail;
  const wrong = [];
  let appsSeen = 0, otherSeen = 0;
  for (const r of reads) {
    const phone = r.width < 700;
    const where = phone ? "390 wide" : "1440 wide";
    if (r.noPalette) return cannotRun(where + ": no palette row showed after Control+K");
    const apps = r.rows.filter((x) => x.group === "Applications");
    const other = r.rows.filter((x) => x.group !== "Applications");
    if (phone) { appsSeen += apps.length; otherSeen += other.length; }
    if (r.field === null) return cannotRun(where + ": the palette showed no search field");
    if (phone) {
      for (const [list, file, label] of [[apps, APPS, "Applications"], [other, GROUPS, "palette group"]]) {
        const low = list.filter((x) => x.h < TOUCH_MIN);
        if (low.length) wrong.push(where + ": " + low.length + " of " + list.length + " " + label + " rows are under " + TOUCH_MIN + " px (" + low.slice(0, 3).map((x) => '"' + x.text + '" ' + x.h).join(", ") + ") (" + file + " rows ride " + KIT + " CommandItem)");
      }
      if (r.field < FIELD_MIN) wrong.push(where + ": the search field computes " + r.field + " px, under " + FIELD_MIN + " (" + KIT + " CommandInput)");
    } else {
      const tall = r.rows.filter((x) => x.h >= TOUCH_MIN);
      if (tall.length) wrong.push(where + ": " + tall.length + " rows grew to " + TOUCH_MIN + " px or more at a desk (" + KIT + ")");
      if (r.field !== 14) wrong.push(where + ": the search field computes " + r.field + " px, not the desk's 14 (" + KIT + ")");
    }
  }
  if (!otherSeen) return cannotRun("390 wide: the palette drew no row outside the Applications group");
  if (!appsSeen) return cannotRun("390 wide: the palette drew no Applications row, so PaletteSwitcherGroup.tsx was not measured");
  if (wrong.length) return broken(wrong.join("; "));
  return held("at 390 wide every palette row (" + appsSeen + " Applications, " + otherSeen + " others) stands 44 px or taller and the field computes 16 px or more; at 1440 the rows stay under 44 px and the field 14 px");
});
