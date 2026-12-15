// folder_root_row.mjs — the walk and the verdict the '..' row cases of the folder browser share (cases/wizard/).
//   WALK_DOWN        page-side source: reads the opened dialog at its top folder, presses '..' if it is offered there, presses the
//                    first folder row, reads one folder down, presses '..' there and reads where it led
//   rootRowChecks(r, where, places) -> the sentences of what is wrong in that reading
// The REAL server answers (nothing is faked): the browser opens at the folder the server allows, GET browse-filesystem only.
// Nothing is written and no model is called. The cases walk the app "cloudcli" at 1440x900 and 390x844 through lib/folder_failed_read.mjs.
export const WALK_DOWN = String.raw`
  const dots = (s) => s.buttons.some((b) => b.t === '..');
  const waitPath = async (not) => {
    for (let i = 0; i < 40; i++) { const s = await readDialog(); if (s.open && s.code.length && s.code[0] !== not) return s; await sleep(250); }
    return null;
  };
  const press = async (name) => { await page.locator(DLG).getByRole('button', { name, exact: true }).first().click(); await sleep(1500); };
  const root = await waitPath(null);
  if (!root) { out.noDialog = true; return out; }
  out.root = root; out.rootDots = dots(root);
  if (out.rootDots) { await press('..'); out.afterRootDots = await readDialog(); }
  const row = page.locator(DLG).getByRole('button', { name: 'Select', exact: true }).first().locator('xpath=preceding-sibling::button[1]');
  if (await row.count() === 0) { out.noDialog = true; return out; }
  out.downName = ((await row.textContent()) || '').trim();
  await row.click();
  out.down = await waitPath(root.code[0]);
  if (!out.down) { out.noDialog = true; return out; }
  out.downDots = dots(out.down);
  if (out.downDots) { await press('..'); out.up = (await waitPath(out.down.code[0])) || await readDialog(); }
  return out;
`;

export function rootRowChecks(r, where, places) {
  const wrong = [];
  const top = r.root.code[0];
  if (r.rootDots) {
    const a = r.afterRootDots;
    wrong.push(where + ": the '..' row is offered at the top folder " + top + " and pressing it leaves " + JSON.stringify(a && a.code[0]) + " standing with " + JSON.stringify(a ? a.text.slice(0, 160) : "") + " (fails in " + places + ")");
  }
  if (!r.downDots) wrong.push(where + ": one folder below the top (" + r.down.code[0] + ") no '..' row is offered, so there is no way back up (fails in " + places + ")");
  else if (!r.up || r.up.code[0] !== top) wrong.push(where + ": '..' pressed in " + r.down.code[0] + " did not return to " + top + " (it shows " + JSON.stringify(r.up && r.up.code[0]) + ") (fails in " + places + ")");
  return wrong;
}
