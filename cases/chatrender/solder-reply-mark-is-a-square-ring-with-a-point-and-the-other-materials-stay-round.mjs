// With the transcript's reading.css over tokens.css, by day and by night, a reply mark (data-reply-mark) of material
// solder, at a reply's head or as a still subagent's mark, is drawn → it is a 14px ring inked var(--solder) with
// corners of 3px and a radial-gradient point of var(--solder) at its centre, while the tube, wire, plasma and mercury
// marks stay fully round (50%) with no point.
//
// Read in the repo's own Chromium: the sheets are put on a blank page over the markup the app draws for these marks,
// and the computed styles are read by day (:root) and by night (.dark). No server is asked; nothing is written.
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
const SHEETS = ["src/shared/ui/verve/tokens.css","src/modules/chat/transcript/reading.css"];
const MARKUP = '<span id="ink" style="color: var(--solder)"></span>' +
  '<span data-reply-mark="solder" id="reply" role="img"></span>' +
  '<span data-subagent-core="still" data-material="solder"><span data-reply-mark="solder" id="sub"></span></span>' +
  '<span data-reply-mark="tube" id="tube"></span><span data-reply-mark="mercury" id="mercury"></span>' +
  '<span data-reply-mark="wire" id="wire"></span><span data-reply-mark="plasma" id="plasma"></span>';

function judgeInPage(dark) {
  document.documentElement.classList.toggle("dark", dark);
  const cs = (id) => getComputedStyle(document.getElementById(id));
  const out = [];
  const root = getComputedStyle(document.documentElement).getPropertyValue("--solder").trim();
  if (!root) out.push("--solder is not defined");
  const ink = cs("ink").color;
  for (const id of ["reply", "sub"]) {
    const c = cs(id);
    if (c.borderTopLeftRadius !== "3px") out.push(id + " solder mark corners " + c.borderTopLeftRadius + ", not 3px");
    if (c.borderTopColor !== ink) out.push(id + " solder mark ring " + c.borderTopColor + ", not var(--solder) " + ink);
    if (!/radial-gradient/.test(c.backgroundImage) || c.backgroundImage.indexOf(ink) < 0) out.push(id + " solder mark has no point in var(--solder): " + c.backgroundImage.slice(0, 80));
    if (c.width !== "14px" || c.height !== "14px") out.push(id + " solder mark is " + c.width + "x" + c.height + ", not 14px");
  }
  for (const id of ["tube", "mercury", "wire", "plasma"]) {
    const c = cs(id);
    if (c.borderTopLeftRadius !== "50%") out.push(id + " mark corners " + c.borderTopLeftRadius + ", not round");
    if (c.backgroundImage !== "none") out.push(id + " mark carries a point");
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
  return held("the solder reply mark and the still subagent mark are 14px rings inked var(--solder) with 3px corners and a centred point, and tube, wire, plasma and mercury stay round with none, by day and by night");
});