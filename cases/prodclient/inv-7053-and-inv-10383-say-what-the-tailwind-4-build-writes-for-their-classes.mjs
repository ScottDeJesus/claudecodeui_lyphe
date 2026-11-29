// protects: src/tailwind/motion.css, src/tailwind/names.css, vite-plugins/styleChain.js, package.json
// writes: none
//
// A scratch sheet of the repo's theme.css, names.css and motion.css, built through styleChain.js with min-[40rem]:flex before min-[700px]:grid and motion-safe:animate-shape-rise with [animation-delay:60ms] → the rules it writes are read → INV-10383 stands only if a breakpoint was dropped, and INV-7053 stands saying the delay rule is written on the side of the motion-safe block the build wrote it

import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";
import { buildStylesheet } from "../lib/stylesheet_build.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const DOCSTORE = path.join(os.homedir(), ".claude/scripts/docstore");
const docstore = (args) => spawnSync(DOCSTORE, args, { encoding: "utf8", timeout: 30000 });
const governsOf = (row) => (Array.isArray(row.governs) ? row.governs.join(" ") : String(row.governs ?? ""));

/** The standing row; null when the store refuses it (retired or unknown); a string saying why the store did not answer. */
function standing(token) {
  const r = docstore(["get", token]);
  if (r.status === 2 && !String(r.stdout).trim()) return null;
  if (r.status !== 0) return "docstore get " + token + " exited " + r.status + ": " + String(r.stderr).trim().slice(0, 120);
  try { return JSON.parse(r.stdout).row; } catch { return "docstore get " + token + " printed no JSON"; }
}

/** The tokens docstore search finds for some words, or a string saying why it did not answer. */
function searched(words) {
  const r = docstore(["search", words]);
  if (r.status !== 0) return "docstore search " + words + " exited " + r.status + ": " + String(r.stderr).trim().slice(0, 120);
  try { return (JSON.parse(r.stdout).rows ?? []).map((row) => row.token).filter(Boolean); } catch { return "docstore search " + words + " printed no JSON"; }
}

const CLASSES = '<div class="min-[40rem]:flex min-[700px]:grid"></div>\n<div class="motion-safe:animate-shape-rise [animation-delay:60ms]"></div>\n';
const SAYS_BEFORE = /before the[^|]*?prefers-reduced-motion/i;
const SAYS_AFTER = /after the[^|]*?prefers-reduced-motion/i;
const SAYS_DROPPED = /(?<!no longer |never |not |nothing )\bdrop(?:s|ped)?\b/i;

runCase(async (t) => {
  const dir = await scratchDir(t, "tailwind-4-mechanisms");
  fs.writeFileSync(path.join(dir, "classes.html"), CLASSES);
  const sheet = path.join(dir, "mechanisms.css");
  fs.writeFileSync(sheet, [
    "@import " + JSON.stringify(path.join(REPO, "node_modules/tailwindcss/theme.css")) + ";",
    "@import " + JSON.stringify(path.join(REPO, "src/tailwind/names.css")) + ";",
    "@import " + JSON.stringify(path.join(REPO, "src/tailwind/motion.css")) + ";",
    '@source "./classes.html";',
    "@tailwind utilities source(none);",
    "",
  ].join("\n"));
  const built = await buildStylesheet(t, sheet);
  if (!built.vite) return cannotRun("no Vite 8 or later in node_modules/vite");
  if (built.status !== 0 || !built.css) return cannotRun("Vite " + built.vite.version + " did not build the scratch sheet (exit " + built.status + "): " + (built.printed.trim().split("\n").slice(-1)[0] || "").slice(0, 160));
  const css = built.css.replace(/\\/g, "");
  const rem = css.includes("min-[40rem]:flex");
  const px = css.includes("min-[700px]:grid");
  const delayAt = css.indexOf("[animation-delay:60ms]");
  const motionAt = css.indexOf("motion-safe:animate-shape-rise");
  if (!rem && !px) return cannotRun("the scratch sheet wrote neither arbitrary breakpoint: its @source was not scanned");
  if (delayAt < 0 || motionAt < 0) return cannotRun("the scratch sheet wrote no [animation-delay:60ms] rule or no motion-safe:animate-shape-rise rule");
  const dropped = !(rem && px);
  const measured = delayAt < motionAt ? "before" : "after";
  const wrong = [];
  const inv10383 = standing("INV-10383");
  if (typeof inv10383 === "string") return cannotRun(inv10383);
  if (dropped && inv10383 === null) wrong.push("the build dropped the " + (rem ? "px" : "rem") + " breakpoint and INV-10383 no longer stands to say so");
  if (!dropped && inv10383 && SAYS_DROPPED.test(String(inv10383.title) + "\n" + String(inv10383.body))) wrong.push("both breakpoints were written and INV-10383 still says one is dropped");
  const inv7053 = standing("INV-7053");
  if (typeof inv7053 === "string") return cannotRun(inv7053);
  if (inv7053 === null) wrong.push("INV-7053 no longer stands");
  else {
    const text = String(inv7053.body ?? "");
    const says = SAYS_BEFORE.test(text) ? "before" : SAYS_AFTER.test(text) ? "after" : null;
    if (says !== measured) wrong.push("the build writes the [animation-delay:60ms] rule " + measured + " the motion-safe block and INV-7053 says " + (says ?? "no order"));
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("Vite " + built.vite.version + ": both arbitrary breakpoints " + (dropped ? "NOT " : "") + "written, INV-10383 " + (inv10383 ? "stands" : "retired") + "; the delay rule written " + measured + " the motion-safe block, as INV-7053 says");
});
