// With reading.css over tokens.css, by day and by night, a reply mark carries data-reply-mark solder → it is a square ring with a
// point: corners of 3px, its border in var(--solder), and a radial point in the same ink at its middle; a tube mark beside it
// stays a round ring (50%) with no point, in var(--tube).
//
// Read in the repo's own Chromium: the sheets are put on a blank page over the span the transcript draws, and the computed
// styles are read by day (:root) and by night (.dark). No server is asked; nothing is written.
//
// protects: src/modules/chat/transcript/reading.css, src/shared/ui/verve/tokens.css
// writes: none

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = REPO;
const SHEETS = ["src/shared/ui/verve/tokens.css", "src/modules/chat/transcript/reading.css"];
const MARKUP = '<span id="inkS" style="color: var(--solder)"></span><span id="inkT" style="color: var(--tube)"></span>' +
  '<p style="display:flex"><span role="img" data-reply-mark="solder" id="s"></span><span role="img" data-reply-mark="tube" id="t"></span></p>';

function judgeInPage(dark) {
  document.documentElement.classList.toggle("dark", dark);
  const cs = (id) => getComputedStyle(document.getElementById(id));
  const out = [];
  const solder = cs("inkS").color;
  const tube = cs("inkT").color;
  if (!getComputedStyle(document.documentElement).getPropertyValue("--solder").trim()) out.push("--solder is not defined");
  const s = cs("s");
  if (s.borderTopLeftRadius !== "3px") out.push("solder mark corners " + s.borderTopLeftRadius + ", not 3px");
  if (s.borderTopColor !== solder) out.push("solder mark ring " + s.borderTopColor + ", not var(--solder) " + solder);
  if (!s.backgroundImage.includes("radial-gradient") || !s.backgroundImage.includes(solder)) out.push("solder mark has no point in its ink: " + s.backgroundImage.slice(0, 80));
  const t = cs("t");
  if (t.borderTopLeftRadius !== "50%") out.push("tube mark corners " + t.borderTopLeftRadius + ", not round");
  if (t.backgroundImage !== "none") out.push("tube mark gained a point: " + t.backgroundImage.slice(0, 60));
  if (t.borderTopColor !== tube) out.push("tube mark ring " + t.borderTopColor + ", not var(--tube)");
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
  return held("a solder reply mark is a 3px-cornered ring in var(--solder) with a radial point in that ink, and a tube mark stays a round ring with no point, by day and by night");
});