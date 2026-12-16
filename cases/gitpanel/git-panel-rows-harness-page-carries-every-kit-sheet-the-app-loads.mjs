// The git-panel rows harness's page carries every kit sheet the app loads (card c-2767).
//
// The harness builds the repo's stylesheet through Vite and serves it to a fresh page of the checks browser as /app.css. The app's own
// /app.css is src/main.tsx's tokens.css, index.css and the sheets src/shared/ui/index.ts imports (controls, feedback, surfaces, panels, ...).
// This case reads every Vite build the harness makes (lib/kit_sheets.mjs) and requires each imported sheet's rules in it: a harness that
// builds only src/index.css draws the kit's components bare, so a change to feedback.css or controls.css can neither break nor satisfy the
// cases that say they protect them (card c-2767, a regression of c-2729). Nothing is written outside the case's scratch.
//
// protects: cases/lib/git_panel_rows.mjs, src/modules/git-panel/changes/ChangesReadOnlyView.tsx, src/shared/ui/verve/tokens.css, src/shared/ui/verve/controls.css, src/shared/ui/verve/feedback.css, src/shared/ui/index.ts, src/main.tsx
// writes: none

import { broken, held, runCase } from "../lib/case.mjs";
import { prepare } from "../lib/git_panel_rows.mjs";
import { absentSheets, builtWith, sheetNames } from "../lib/kit_sheets.mjs";

runCase(async (t) => {
  const { result: r, css } = await builtWith(t, () => prepare(t));
  if (r.fail) return broken(r.fail);
  const lacking = absentSheets(css);
  if (lacking.length) return broken("cases/lib/git_panel_rows.mjs: its stylesheet (" + css.length + " characters) lacks " + lacking.join("; "));
  return held("the harness's stylesheet carries all " + sheetNames().length + " verve sheets");
});
