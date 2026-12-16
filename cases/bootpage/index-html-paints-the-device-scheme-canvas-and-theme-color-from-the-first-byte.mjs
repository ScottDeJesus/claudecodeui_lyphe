// protects: index.html
// writes: none
//
// From the first byte, with the bundle still on its way and no kept theme, index.html paints the canvas of the device's
// scheme (dark on a dark device, light on a light one, never the browser's white), the theme-color meta names the colour
// painted, and the loading line reads against it at a contrast of 4.5 or more. The painted corners are read off a screenshot,
// at 1440x900 and 390x844.

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { SIZES, closeness, contrast, luminance, openBoot, paintedCorners, readMark, themeColorOf } from "../lib/boot_page.mjs";

const DARK_BELOW = 0.1;
const LIGHT_ABOVE = 0.7;
const READABLE = 4.5;

runCase(async (t) => {
  const app = await withPage(t);
  const fails = [];
  for (const size of SIZES) {
    for (const scheme of ["dark", "light"]) {
      const where = size.width + "x" + size.height + " " + scheme + " device";
      const page = await openBoot(app, { size, scheme });
      try {
        const corners = await paintedCorners(page, size);
        const bad = corners.find((c) => (scheme === "dark" ? luminance(c) >= DARK_BELOW : luminance(c) <= LIGHT_ABOVE));
        if (bad) { fails.push(where + ": a corner paints rgb(" + bad.join(",") + "), not a " + scheme + " canvas"); continue; }
        const meta = await themeColorOf(page);
        if (!meta.rgb || !closeness(meta.rgb, corners[0])) fails.push(where + ": theme-color is " + meta.content + ", the canvas paints rgb(" + corners[0].join(",") + ")");
        const m = await readMark(page);
        if (!m.marks) { fails.push(where + ": no loading line to read"); continue; }
        const ratio = contrast(m.color, m.opacity, corners[0]);
        if (ratio < READABLE) fails.push(where + ": the loading line's contrast is " + ratio.toFixed(1) + ", under " + READABLE);
      } finally {
        await page.context().close();
      }
    }
  }
  if (fails.length) return broken(fails.slice(0, 3).join(" | ") + (fails.length > 3 ? " | +" + (fails.length - 3) + " more" : ""));
  return held("the canvas paints the device's scheme from the first byte, theme-color names it, and the loading line reads at " + READABLE + " or more, both sizes");
});
