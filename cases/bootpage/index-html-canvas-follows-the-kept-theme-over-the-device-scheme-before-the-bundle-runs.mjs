// protects: index.html
// writes: none
//
// The kept theme outranks the device's scheme before the bundle has run: with localStorage "user-preferences" holding
// theme dark on a light device the canvas paints dark, with theme light on a dark device it paints light, and the
// theme-color meta names the colour painted — the colour ThemeContext will choose at mount, so the app does not flash.
// Read with /src/main.tsx held, at 1440x900 and 390x844.

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { SIZES, closeness, luminance, openBoot, paintedCorners, themeColorOf } from "../lib/boot_page.mjs";

const DARK_BELOW = 0.1;
const LIGHT_ABOVE = 0.7;
const CASES = [
  { scheme: "light", kept: "dark" },
  { scheme: "dark", kept: "light" },
];

runCase(async (t) => {
  const app = await withPage(t);
  const fails = [];
  for (const size of SIZES) {
    for (const { scheme, kept } of CASES) {
      const where = size.width + "x" + size.height + " " + scheme + " device, kept " + kept;
      const page = await openBoot(app, { size, scheme, prefs: JSON.stringify({ theme: kept }) });
      try {
        const corners = await paintedCorners(page, size);
        const bad = corners.find((c) => (kept === "dark" ? luminance(c) >= DARK_BELOW : luminance(c) <= LIGHT_ABOVE));
        if (bad) { fails.push(where + ": a corner paints rgb(" + bad.join(",") + "), not the kept " + kept + " canvas"); continue; }
        const meta = await themeColorOf(page);
        if (!meta.rgb || !closeness(meta.rgb, corners[0])) fails.push(where + ": theme-color is " + meta.content + ", the canvas paints rgb(" + corners[0].join(",") + ")");
      } finally {
        await page.context().close();
      }
    }
  }
  if (fails.length) return broken(fails.slice(0, 3).join(" | ") + (fails.length > 3 ? " | +" + (fails.length - 3) + " more" : ""));
  return held("the kept theme paints the canvas and theme-color over the device's scheme, both sizes");
});
