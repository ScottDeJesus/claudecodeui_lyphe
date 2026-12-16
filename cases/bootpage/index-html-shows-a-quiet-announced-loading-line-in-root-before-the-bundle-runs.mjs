// protects: index.html
// writes: none
//
// Before the bundle has run, #root of index.html already holds a quiet static loading line a screen reader announces:
// a [role=status] node carrying data-cloudcli-watchdog (so the watchdog's appChildren() does not count it as the app),
// with a word about loading, drawn inside the viewport, animating nothing. Read with /src/main.tsx held, on a light and a
// dark device, at 1440x900 and 390x844 (card: the page is an empty white screen until the bundle runs).

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { SIZES, openBoot, readMark } from "../lib/boot_page.mjs";

runCase(async (t) => {
  const app = await withPage(t);
  const fails = [];
  for (const size of SIZES) {
    for (const scheme of ["light", "dark"]) {
      const where = size.width + "x" + size.height + " " + scheme;
      const page = await openBoot(app, { size, scheme });
      try {
        const m = await readMark(page);
        if (!m.root) { fails.push(where + ": the page has no #root"); continue; }
        if (!m.marks) { fails.push(where + ": #root holds no [role=status][data-cloudcli-watchdog] node (children " + m.children + ", text '" + m.text + "')"); continue; }
        if (m.counted) fails.push(where + ": " + m.counted + " child of #root would count as the app for appChildren()");
        if (!/load/i.test(m.markText)) fails.push(where + ": the line says '" + m.markText + "', no word about loading");
        if (!m.visible) fails.push(where + ": the node has no box or is hidden");
        if (!m.textInside) fails.push(where + ": its text leaves the viewport");
        if (m.animated) fails.push(where + ": it animates");
      } finally {
        await page.context().close();
      }
    }
  }
  if (fails.length) return broken(fails.slice(0, 3).join(" | ") + (fails.length > 3 ? " | +" + (fails.length - 3) + " more" : ""));
  return held("at 1440x900 and 390x844, light and dark, #root holds a static role=status loading line carrying data-cloudcli-watchdog, inside the viewport, none of it counted as the app");
});
