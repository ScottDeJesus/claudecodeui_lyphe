// The Astrolabe style guide names the kit's Slider as its one range control (card c-1349): components/Slider/ holds a
// preview.html whose card sits in the Controls group, design-system/README.md's Slider line links to a file that is in
// the repo (the page itself is docstore row MAN-10531: the export guard refuses a new README.md), the Controls line of
// design-system/astrolabe/README.md names Slider, and the preview, shown the way the catalogue shows a page (bundle.css,
// React 18 and bundle.js in its head, lib/astrolabe_catalogue.mjs), draws a slider (role=slider or a range input) with
// an accessible name, whose box fits the window, on a page no wider than the window, with no uncaught page error.
//
// Read at 1440x900 and 390x844 in the checks browser under a made-up origin; every outside request is refused.
// Nothing is written.
//
// protects: design-system/astrolabe/components/Slider/, design-system/README.md, design-system/astrolabe/README.md, design-system/astrolabe/components/bundle.js, design-system/astrolabe/components/bundle.css
// writes: none

import fs from "node:fs";
import path from "node:path";

import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { DESIGN_SYSTEM, REPO, SIZES, missingReact, onCatalogue, readGuide } from "../lib/astrolabe_catalogue.mjs";

const CONTROL = "Slider";
const PREVIEW = "components/" + CONTROL + "/preview.html";
const WAIT_MS = 15000;
const NAMED = new RegExp("\\b" + CONTROL + "\\b");

/** Every slider on the page as data, with the window's and the page's widths. Runs in the page. */
const SLIDERS = () => {
  const text = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");
  const name = (el) => {
    const by = (el.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean).map((id) => text(document.getElementById(id))).join(" ");
    return (el.getAttribute("aria-label") || "").trim() || by.trim() || (el.labels && el.labels[0] ? text(el.labels[0]) : "") || text(el.closest("label"));
  };
  return {
    window: window.innerWidth,
    page: document.documentElement.scrollWidth,
    sliders: Array.from(document.querySelectorAll('[role="slider"], input[type="range"]')).map((el) => {
      const box = el.getBoundingClientRect();
      return { name: name(el), width: Math.round(box.width), height: Math.round(box.height), left: Math.round(box.left), right: Math.round(box.right) };
    }),
  };
};

async function judge(page, size) {
  return onCatalogue(page, size, PREVIEW, async (errors) => {
    const drawn = await page
      .waitForFunction(() => document.querySelector('[role="slider"], input[type="range"]') !== null, null, { timeout: WAIT_MS })
      .then(() => true, () => false);
    const fails = [];
    if (errors.length) fails.push("the preview threw: " + errors[0]);
    if (!drawn) return fails.concat(["the preview draws no slider (role=slider or a range input) in " + WAIT_MS / 1000 + " s"]);
    const s = await page.evaluate(SLIDERS);
    if (s.sliders.some((x) => !x.name)) fails.push("a slider has no accessible name");
    if (s.sliders.some((x) => x.width < 1 || x.height < 1)) fails.push("a slider is drawn with no box");
    if (s.sliders.some((x) => x.left < -1 || x.right > s.window + 1)) fails.push("a slider runs out of the " + s.window + " px window");
    if (s.page > s.window + 1) fails.push("the page is " + s.page + " px wide in a " + s.window + " px window");
    return fails;
  });
}

runCase(async (t) => {
  const absent = missingReact();
  if (absent) return cannotRun("React 18's UMD build is not at " + absent);
  const fails = [];
  const preview = readGuide("astrolabe/" + PREVIEW);
  if (preview === null) fails.push("design-system/astrolabe/" + PREVIEW + " is not there");
  else if (!/@dsCard\s+group="Controls"/.test(preview.split("\n")[0])) fails.push(PREVIEW + "'s first line carries no @dsCard group=\"Controls\"");
  const index = readGuide("README.md");
  const entry = index === null ? null : index.split("\n").find((line) => line.startsWith("- [" + CONTROL + "]("));
  if (!entry) fails.push("design-system/README.md has no " + CONTROL + " line");
  else {
    const open = entry.indexOf("](") + 2;
    const target = entry.slice(open, entry.indexOf(")", open));
    const file = path.resolve(DESIGN_SYSTEM, target.split("#")[0]);
    if (!target.split("#")[0] || !file.startsWith(REPO + "/") || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      fails.push("design-system/README.md's " + CONTROL + " line links to " + target + ", which is not a file in the repo");
    }
  }
  const guide = readGuide("astrolabe/README.md");
  const controls = guide === null ? null : guide.split("\n").find((line) => /^- \*\*Controls\*\*/.test(line));
  if (!controls) fails.push("design-system/astrolabe/README.md has no Controls line");
  else if (!NAMED.test(controls)) fails.push("the Controls line of design-system/astrolabe/README.md does not name " + CONTROL);
  if (preview !== null) {
    const app = await withPage(t, { viewport: SIZES[0] });
    const seen = new Map();
    for (const size of SIZES) {
      for (const fail of await judge(app, size)) seen.set(fail, (seen.get(fail) || []).concat([size.width + "x" + size.height]));
    }
    for (const [fail, sizes] of seen) fails.push(sizes.length === SIZES.length ? fail : fail + " (" + sizes.join(",") + ")");
  }
  if (fails.length) return broken(fails.slice(0, 4).join(" | ") + (fails.length > 4 ? " | +" + (fails.length - 4) + " more" : ""));
  return held("components/" + CONTROL + "/preview.html is Controls-carded, design-system/README.md's " + CONTROL + " line links to a file that is there, the Controls line names " + CONTROL + ", and the preview draws a named slider that fits the window at 1440x900 and 390x844 with no page error");
});
