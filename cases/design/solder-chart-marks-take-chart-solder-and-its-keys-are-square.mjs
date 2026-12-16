// With the kit's readings.css over tokens.css, by day and by night, a mix bar's part and key, a dumbbell's key and a
// day chart's mark carry data-material solder → each wears var(--chart-solder) (distinct from --chart-tube), the mix
// bar's and dumbbell's solder keys have corners of 1px, and their tube keys stay round (50%) in var(--chart-tube).
//
// Read in the repo's own Chromium: the sheets are put on a blank page over the markup the app draws for these marks,
// and the computed styles are read by day (:root) and by night (.dark). No server is asked; nothing is written.
//
// protects: src/shared/ui/verve/readings.css, src/shared/ui/verve/tokens.css
// writes: none

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = REPO;
const SHEETS = ["src/shared/ui/verve/tokens.css","src/shared/ui/verve/readings.css"];
const MARKUP = '<span id="ink" style="color: var(--chart-solder)"></span><span id="inkT" style="color: var(--chart-tube)"></span>' +
  '<div class="vv-mixbar"><span class="vv-mixbar__part" data-material="solder" id="part"></span>' +
  '<span class="vv-mixbar__dot" data-material="solder" id="mdot"></span><span class="vv-mixbar__dot" data-material="tube" id="mdotT"></span></div>' +
  '<div class="vv-dumbbell"><span class="vv-dumbbell__dot-key" data-material="solder" id="key"></span>' +
  '<span class="vv-dumbbell__dot-key" data-material="tube" id="keyT"></span></div>' +
  '<div class="vv-daychart"><span data-material="solder" id="day" style="color: var(--vv-mark)"></span></div>';

function judgeInPage(dark) {
  document.documentElement.classList.toggle("dark", dark);
  const cs = (id) => getComputedStyle(document.getElementById(id));
  const out = [];
  const ink = cs("ink").color;
  const tube = cs("inkT").color;
  if (!getComputedStyle(document.documentElement).getPropertyValue("--chart-solder").trim()) out.push("--chart-solder is not defined");
  if (ink === tube) out.push("--chart-solder reads the same as --chart-tube");
  for (const id of ["part", "mdot", "key"]) {
    if (cs(id).backgroundColor !== ink) out.push(id + " wears " + cs(id).backgroundColor + ", not var(--chart-solder) " + ink);
  }
  if (cs("day").color !== ink) out.push("a day chart's solder mark --vv-mark " + cs("day").color + ", not " + ink);
  for (const id of ["mdot", "key"]) {
    if (cs(id).borderTopLeftRadius !== "1px") out.push(id + " solder key corners " + cs(id).borderTopLeftRadius + ", not 1px");
  }
  for (const id of ["mdotT", "keyT"]) {
    if (cs(id).borderTopLeftRadius !== "50%") out.push(id + " tube key corners " + cs(id).borderTopLeftRadius + ", not round");
    if (cs(id).backgroundColor !== tube) out.push(id + " tube key wears " + cs(id).backgroundColor);
  }
  return out;
}

runCase(async (t) => {
  const css = [];
  for (const rel of SHEETS) {
    const file = path.join(ROOT, rel);
    if (!fs.existsSync(file)) return cannotRun(rel + " is not on disk");
    css.push(fs.readFileSync(file, "utf8"));
  }
  let chromium;
  try {
    ({ chromium } = createRequire(path.join(REPO, "package.json"))("playwright"));
  } catch (error) {
    return cannotRun("the repo's playwright would not load: " + String(error.message || error).split("\n")[0]);
  }
  const browser = await chromium.launch();
  t.defer(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.setContent("<!doctype html><html><head></head><body>" + MARKUP + "</body></html>");
  for (const content of css) await page.addStyleTag({ content });
  const fails = [];
  for (const dark of [false, true]) {
    for (const fail of await page.evaluate(judgeInPage, dark)) fails.push((dark ? "night: " : "day: ") + fail);
  }
  if (fails.length) return broken(fails.slice(0, 4).join(" | ") + (fails.length > 4 ? " | +" + (fails.length - 4) + " more" : ""));
  return held("mix bar part and key, dumbbell key and day chart mark wear var(--chart-solder), the solder keys have 1px corners and the tube keys stay round in var(--chart-tube), by day and by night");
});