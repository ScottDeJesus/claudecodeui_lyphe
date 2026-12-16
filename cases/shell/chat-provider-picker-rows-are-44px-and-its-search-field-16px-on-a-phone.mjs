// protects: src/shared/ui/Command.tsx, src/modules/chat/transcript/ProviderSelectionEmptyState.tsx
// writes: none
//
// THE CHAT'S PROVIDER PICKER RIDES THE KIT'S FINGER SIZE (card c-2748). The new-chat screen's (the walk's session/new) "Click to change model" card opens a dialog whose
// model rows are the shared Command kit's CommandItem (with an ml-4 border-l pl-4 override) and whose search field is its CommandInput. At 390
// wide every row must measure 44 px or more and the field compute 16 px or more; a one-line model row (label equal to its value) is the case
// that stood at 32 px before the cure, and the field stood at 14 px. At 1440 wide the picker is only opened and read, never judged. No model
// call, nothing written; the picker is opened and never chosen from.

import { runCase, held, broken, cannotRun } from "../lib/case.mjs";
import { walkCommand, TOUCH_MIN, FIELD_MIN } from "../lib/command_rows.mjs";

const OPEN = `
  await page.waitForTimeout(1500);
  const card = page.getByText('Click to change model').first();
  try { await page.getByText('Click to change model').first().waitFor({ state: 'visible', timeout: 15000 }); } catch (e) { out.noCard = true; return out; }
  await card.click();
  try { await page.waitForSelector('[role=dialog] [cmdk-item]', { timeout: 15000 }); } catch (e) { out.noRows = true; return out; }
  await page.waitForTimeout(500);
  Object.assign(out, await readRows('[role=dialog]'));
  return out;
`;

const KIT = "src/shared/ui/Command.tsx";
const PICKER = "src/modules/chat/transcript/ProviderSelectionEmptyState.tsx";

runCase(async () => {
  const { reads, fail } = await walkCommand(OPEN, { open: "session", with: { session: "new" } });
  if (fail) return fail;
  const wrong = [];
  for (const r of reads) {
    const phone = r.width < 700;
    const where = phone ? "390 wide" : "1440 wide";
    if (r.noCard) return cannotRun(where + ": the new-chat screen showed no visible 'Click to change model' card");
    if (r.noRows) return cannotRun(where + ": the picker dialog showed no model row");
    if (!phone) continue;
    const low = r.rows.filter((x) => x.h < TOUCH_MIN);
    if (low.length) wrong.push(where + ": " + low.length + " of " + r.rows.length + " picker rows are under " + TOUCH_MIN + " px (" + low.slice(0, 3).map((x) => '"' + x.text + '" ' + x.h).join(", ") + ") (" + PICKER + " rows ride " + KIT + " CommandItem)");
    if (r.field === null) return cannotRun(where + ": the picker showed no search field");
    if (r.field < FIELD_MIN) wrong.push(where + ": the picker's search field computes " + r.field + " px, under " + FIELD_MIN + " (" + KIT + " CommandInput)");
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("at 390 wide every provider-picker row stands 44 px or taller and the search field computes 16 px or more");
});
