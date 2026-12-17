// The Banner harness's page carries every kit sheet the app loads, and the refused-press strip keeps its 14 px padding (card c-2767).
//
// The harness builds the repo's stylesheet through Vite and serves it to a fresh page of the checks browser as /app.css. The app's own
// /app.css is src/main.tsx's tokens.css, index.css and the sheets src/shared/ui/index.ts imports (controls, feedback, surfaces, panels, ...).
// This case reads every Vite build the harness makes (lib/kit_sheets.mjs) and requires each imported sheet's rules in it: a harness that
// builds only src/index.css draws the kit's components bare, so a change to feedback.css or controls.css can neither break nor satisfy the
// cases that say they protect them (card c-2767, a regression of c-2729). Nothing is written outside the case's scratch.
//
// protects: cases/lib/banner_press.mjs, src/shared/ui/Banner.tsx, src/modules/git-panel/StartRefusalBanner.tsx, src/shared/ui/verve/tokens.css, src/shared/ui/verve/controls.css, src/shared/ui/verve/feedback.css, src/shared/ui/index.ts, src/main.tsx
// writes: none

import { broken, held, runCase } from "../lib/case.mjs";
import { drawAll } from "../lib/banner_press.mjs";
import { absentSheets, builtWith, sheetNames } from "../lib/kit_sheets.mjs";

const MAX_INNER_AT_390 = 300;

runCase(async (t) => {
  const { result: r, css } = await builtWith(t, () => drawAll(t));
  if (r.fail) return broken(r.fail);
  const found = [];
  const lacking = absentSheets(css);
  if (lacking.length) found.push("cases/lib/banner_press.mjs: its stylesheet (" + css.length + " characters) lacks " + lacking.join("; "));
  const phone = r.sizes.find((s) => s.width < 768);
  for (const s of phone.scns.filter((x) => x.id === "banner" || x.id === "refusal")) {
    if (s.m.fail) { found.push("cases/lib/banner_press.mjs: " + s.id + " at 390: " + s.m.fail); continue; }
    if (!(s.m.innerW <= MAX_INNER_AT_390)) found.push("cases/lib/banner_press.mjs: the " + s.id + " strip's inner width at 390 is " + s.m.innerW + " px, over " + MAX_INNER_AT_390 + " (it has no padding)");
  }
  if (found.length) return broken(found.join("; "));
  return held("the harness's stylesheet carries all " + sheetNames().length + " verve sheets and the strip's inner width at 390 is at most " + MAX_INNER_AT_390 + " px");
});
