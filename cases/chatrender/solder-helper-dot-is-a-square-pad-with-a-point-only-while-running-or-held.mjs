// With the composer's chatLine.css over tokens.css, by day and by night, a composer core of material solder and a
// helper (.core-helper) of material solder are drawn → the core's --core-ink is var(--solder); the helper's pad is
// ringed var(--solder) with corners of 2px in every state, carries a centred point (radial-gradient at 50% 50%) while
// running or held and none once finished, and a tube helper's dot stays round without that point.
//
// Read in the repo's own Chromium: the sheets are put on a blank page over the markup the app draws for these marks,
// and the computed styles are read by day (:root) and by night (.dark). No server is asked; nothing is written.
//
// protects: src/modules/chat/composer/chatLine.css, src/shared/ui/verve/tokens.css
// writes: none

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = REPO;
const SHEETS = ["src/shared/ui/verve/tokens.css","src/modules/chat/composer/chatLine.css"];
const MARKUP = '<span id="ink" style="color: var(--solder)"></span>' +
  '<div class="chat-inst" data-chat-core-material="solder"><span id="coreInk" style="color: var(--core-ink)"></span></div>' +
  '<div class="chat-inst" data-chat-core-material="tube"><span id="tubeCoreInk" style="color: var(--core-ink)"></span></div>' +
  ["running", "held", "finished"].map((s) => '<button class="core-helper" data-material="solder" data-core-helper="' + s + '"><span class="core-helper__dot" id="d-' + s + '"></span></button>').join("") +
  '<button class="core-helper" data-material="tube" data-core-helper="running"><span class="core-helper__dot" id="t-running"></span></button>';

function judgeInPage(dark) {
  document.documentElement.classList.toggle("dark", dark);
  const cs = (id) => getComputedStyle(document.getElementById(id));
  const out = [];
  const ink = cs("ink").color;
  if (!getComputedStyle(document.documentElement).getPropertyValue("--solder").trim()) out.push("--solder is not defined");
  if (cs("coreInk").color !== ink) out.push("solder core's --core-ink " + cs("coreInk").color + ", not var(--solder) " + ink);
  if (cs("tubeCoreInk").color === ink) out.push("tube core wears solder's ink");
  for (const state of ["running", "held", "finished"]) {
    const c = cs("d-" + state);
    if (c.borderTopLeftRadius !== "2px") out.push(state + " solder pad corners " + c.borderTopLeftRadius + ", not 2px");
    if (c.borderTopColor !== ink) out.push(state + " solder pad ring " + c.borderTopColor + ", not var(--solder) " + ink);
  }
  for (const state of ["running", "held"]) {
    const bg = cs("d-" + state).backgroundImage;
    // A centred gradient is serialized "circle," (the default centre is dropped); the lit dot's is "circle at 34% 30%".
    if (!/radial-gradient\(circle(,| at 50% 50%)/.test(bg)) out.push(state + " solder pad has no centred point: " + bg.slice(0, 70));
  }
  if (cs("d-finished").backgroundImage !== "none") out.push("finished solder pad still carries a point");
  const t = cs("t-running");
  if (t.borderTopLeftRadius !== "50%") out.push("running tube dot corners " + t.borderTopLeftRadius + ", not round");
  if (/radial-gradient\(circle(,| at 50% 50%)/.test(t.backgroundImage)) out.push("running tube dot carries solder's point");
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
  return held("the solder core inks var(--solder); the solder pad is a 2px-cornered ring of var(--solder) with a centred point while running or held and none when finished; the tube dot stays round, by day and by night");
});