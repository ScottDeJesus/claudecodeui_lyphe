// protects: index.html, cases/lib/app.mjs
// writes: none
//
// The checks browser's withPage waits for `PAST_THE_BOOT_SCREEN` (cases/lib/app.mjs) — "a screen under #root that is not the
// boot screen" — and only then reads the identity answer and hands the page to its case. index.html now ships a static loading
// line in #root before the bundle runs; a gate that matches it lets every case that uses withPage read the page before the app
// has drawn (a CANNOT RUN "its identity check got no answer", or a false BROKEN on a half-drawn page). With /src/main.tsx held
// the gate must match nothing. The gate's own text is read from cases/lib/app.mjs, never copied here.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { SIZES, openBoot, readMark } from "../lib/boot_page.mjs";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../lib/app.mjs");

/** A const's string value from app.mjs, with the `${NAME}` holes of a template filled from the other consts. */
function constOf(source, name) {
  const found = new RegExp("const " + name + " = (\"[^\"\\n]*\"|'[^'\\n]*'|`[^`]*`);").exec(source);
  if (!found) return null;
  const raw = found[1].slice(1, -1).replace(/\\"/g, '"');
  return raw.replace(/\$\{(\w+)\}/g, (_, inner) => constOf(source, inner) ?? "");
}

runCase(async (t) => {
  const source = fs.readFileSync(APP, "utf8");
  const gate = constOf(source, "PAST_THE_BOOT_SCREEN");
  if (!gate || gate.includes("${")) return cannotRun("cases/lib/app.mjs no longer spells PAST_THE_BOOT_SCREEN as a const this case can read");
  const app = await withPage(t);
  const fails = [];
  for (const size of SIZES) {
    const page = await openBoot(app, { size, scheme: "light" });
    try {
      const m = await readMark(page);
      if (!m.marks) return cannotRun(size.width + "x" + size.height + ": the page shows no loading line, so the gate has nothing to mistake");
      const matched = await page.locator(gate).count();
      if (matched) fails.push(size.width + "x" + size.height + ": the gate '" + gate + "' matches " + matched + " node of #root while only the loading line is up");
    } finally {
      await page.context().close();
    }
  }
  if (fails.length) return broken(fails.join(" | "));
  return held("the gate matches nothing while #root holds only the loading line, both sizes");
});
