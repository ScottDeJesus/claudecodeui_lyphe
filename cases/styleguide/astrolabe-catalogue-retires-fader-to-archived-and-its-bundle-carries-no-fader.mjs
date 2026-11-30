// The Astrolabe style guide has retired Fader (card c-1349): components/Fader/ is gone, archived/components/Fader/
// holds its README.md and preview.html (the way Rings was retired), neither design-system/README.md nor
// design-system/astrolabe/README.md nor components/index.d.ts names Fader, and components/bundle.js, loaded in a page
// the way the catalogue loads it (lib/astrolabe_catalogue.mjs), leaves a window.Astrolabe that carries no Fader and
// still carries Switch, with no uncaught page error.
//
// Read at 1440x900 and 390x844 in the checks browser under a made-up origin; every outside request is refused.
// Nothing is written.
//
// protects: design-system/astrolabe/components/, design-system/astrolabe/archived/, design-system/README.md, design-system/astrolabe/README.md
// writes: none

import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import fs from "node:fs";
import path from "node:path";

import { ASTROLABE, SIZES, missingReact, onCatalogue, readGuide } from "../lib/astrolabe_catalogue.mjs";

const RETIRED = "Fader";
const KEPT = "Switch";
const NAMED = new RegExp("\\b" + RETIRED + "\\b");

async function judge(page, size) {
  return onCatalogue(page, size, null, async (errors) => {
    const s = await page.evaluate(({ retired, kept }) => {
      const A = window.Astrolabe;
      return { bundle: !!A && typeof A === "object", retired: !!A && A[retired] !== undefined, kept: !!A && A[kept] !== undefined };
    }, { retired: RETIRED, kept: KEPT });
    const fails = [];
    if (errors.length) fails.push("bundle.js threw: " + errors[0]);
    if (!s.bundle) return fails.concat(["components/bundle.js leaves no window.Astrolabe"]);
    if (s.retired) fails.push("window.Astrolabe from components/bundle.js still carries " + RETIRED);
    if (!s.kept) fails.push("window.Astrolabe from components/bundle.js no longer carries " + KEPT);
    return fails;
  });
}

runCase(async (t) => {
  const absent = missingReact();
  if (absent) return cannotRun("React 18's UMD build is not at " + absent);
  const fails = [];
  if (fs.existsSync(path.join(ASTROLABE, "components", RETIRED))) fails.push("design-system/astrolabe/components/" + RETIRED + "/ is still there");
  for (const file of ["README.md", "preview.html"]) {
    if (readGuide("astrolabe/archived/components/" + RETIRED + "/" + file) === null) fails.push("archived/components/" + RETIRED + "/" + file + " is not there");
  }
  for (const rel of ["README.md", "astrolabe/README.md", "astrolabe/components/index.d.ts"]) {
    const text = readGuide(rel);
    if (text === null) fails.push("design-system/" + rel + " is not there");
    else if (NAMED.test(text)) fails.push("design-system/" + rel + " still names " + RETIRED);
  }
  const app = await withPage(t, { viewport: SIZES[0] });
  const seen = new Map();
  for (const size of SIZES) {
    for (const fail of await judge(app, size)) seen.set(fail, (seen.get(fail) || []).concat([size.width + "x" + size.height]));
  }
  for (const [fail, sizes] of seen) fails.push(sizes.length === SIZES.length ? fail : fail + " (" + sizes.join(",") + ")");
  if (fails.length) return broken(fails.slice(0, 4).join(" | ") + (fails.length > 4 ? " | +" + (fails.length - 4) + " more" : ""));
  return held(RETIRED + " sits under archived/components/ only, no README nor index.d.ts names it, and bundle.js's window.Astrolabe carries " + KEPT + " and no " + RETIRED + " at 1440x900 and 390x844 with no page error");
});
