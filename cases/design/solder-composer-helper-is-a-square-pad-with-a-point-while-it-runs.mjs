// With chatLine.css over tokens.css, by day and by night: a composer core with data-chat-core-material solder inks its rings in
// var(--solder); a helper with data-material solder wears var(--solder) on a square pad (corners of 2px); while it runs or is held
// the pad carries its point (a radial point over a linear ground), and while it is still it does not; a tube helper's dot stays
// round (50%) in var(--tube).
//
// Read in the repo's own Chromium: the sheets are put on a blank page over the composer's own class names, and the computed
// styles are read by day (:root) and by night (.dark). No server is asked; nothing is written.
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
const SHEETS = ["src/shared/ui/verve/tokens.css", "src/modules/chat/composer/chatLine.css"];
const helper = (id, material, state) => '<span class="core-helper" data-material="' + material + '"' + (state ? ' data-core-helper="' + state + '"' : "") +
  '><span class="core-helper__dot" id="' + id + '"></span></span>';
const MARKUP = '<span id="inkS" style="color: var(--solder)"></span><span id="inkT" style="color: var(--tube)"></span>' +
  '<div class="chat-inst" data-chat-core-material="solder"><span id="core" style="color: var(--core-ink)"></span></div>' +
  helper("still", "solder", null) + helper("run", "solder", "running") + helper("held", "solder", "held") + helper("tube", "tube", "running");

function judgeInPage(dark) {
  document.documentElement.classList.toggle("dark", dark);
  const cs = (id) => getComputedStyle(document.getElementById(id));
  const out = [];
  const solder = cs("inkS").color;
  const tube = cs("inkT").color;
  if (!getComputedStyle(document.documentElement).getPropertyValue("--solder").trim()) out.push("--solder is not defined");
  if (cs("core").color !== solder) out.push("the core's ink " + cs("core").color + ", not var(--solder) " + solder);
  for (const id of ["still", "run", "held"]) {
    if (cs(id).borderTopLeftRadius !== "2px") out.push(id + " solder pad corners " + cs(id).borderTopLeftRadius + ", not 2px");
    if (cs(id).borderTopColor !== solder) out.push(id + " solder pad ink " + cs(id).borderTopColor + ", not var(--solder)");
  }
  for (const id of ["run", "held"]) {
    const bg = cs(id).backgroundImage;
    if (!/^radial-gradient\(circle[ ,]/.test(bg) || !bg.includes("linear-gradient")) out.push(id + " solder pad has no point: " + bg.slice(0, 70));
  }
  if (cs("still").backgroundImage.includes("linear-gradient")) out.push("a still solder pad carries the running point");
  if (cs("tube").borderTopLeftRadius !== "50%") out.push("tube dot corners " + cs("tube").borderTopLeftRadius + ", not round");
  if (cs("tube").borderTopColor !== tube) out.push("tube dot ink " + cs("tube").borderTopColor + ", not var(--tube)");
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
  return held("a solder core inks var(--solder); a solder helper is a 2px-cornered pad in var(--solder) with its point only while running or held; a tube dot stays round in var(--tube), by day and by night");
});