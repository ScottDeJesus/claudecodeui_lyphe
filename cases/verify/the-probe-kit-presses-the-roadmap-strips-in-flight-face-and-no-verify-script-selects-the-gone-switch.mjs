// protects: .verify/lib/roadmap-page.mjs, .verify/lib/workspace-entry.mjs, src/modules/roadmap/RoadmapTab.tsx, src/modules/project-workspace/WorkspaceMain.tsx
// writes: none
//
// ONE ROW OF TABS ON THE ROADMAP (ea4bdfb37, 2026-12-08) moved In flight from the Roadmap view's own switch inside [data-roadmap-tab]
// to the Roadmap place's strip. The probe kit's IN_FLIGHT_FACE still selected the old switch and every In flight probe found no tab
// (cure 2026-12-09). This case reads files as text, comments left out: the app draws a [data-place-strip], the kit's In flight selector
// names it, and no .verify script selects [data-roadmap-tab] [role=tab] with no strip beside it on the same line.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const codeOf = (text) => text.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");
const read = (rel) => { try { return codeOf(fs.readFileSync(path.join(ROOT, rel), "utf8")); } catch { return ""; } };
const OLD_SWITCH = /\[data-roadmap-tab\][^'"`]*\[role/;

function walk(rel, out = []) {
  let entries = [];
  try { entries = fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.isDirectory()) { if (!["artifacts", "shots", "node_modules"].includes(e.name)) walk(path.join(rel, e.name), out); }
    else if (/\.m?[jt]sx?$/.test(e.name)) out.push(path.join(rel, e.name));
  }
  return out;
}

runCase(async () => {
  const wrong = [];
  const drawn = walk("src").filter((f) => /\.tsx$/.test(f) && /data-place-strip=/.test(read(f)));
  if (drawn.length === 0) wrong.push("no src/ component draws a [data-place-strip]");
  const kit = read(".verify/lib/roadmap-page.mjs");
  if (!/export const IN_FLIGHT_FACE\b/.test(kit)) wrong.push(".verify/lib/roadmap-page.mjs exports no IN_FLIGHT_FACE");
  if (!/data-place-strip/.test(kit)) wrong.push(".verify/lib/roadmap-page.mjs's In flight selector does not name the place strip — it presses only the view's own switch the workspace no longer draws");
  const stale = [];
  for (const f of walk(".verify")) {
    read(f).split("\n").forEach((line, i) => { if (OLD_SWITCH.test(line) && !/data-place-strip/.test(line)) stale.push(f + ":" + (i + 1)); });
  }
  if (stale.length) wrong.push(stale.length + " .verify line(s) select [data-roadmap-tab] [role=tab] with no strip beside it: " + stale.slice(0, 6).join(", "));
  if (wrong.length) return broken(wrong.join("; "));
  return held("the app draws [data-place-strip] (" + drawn.map((f) => path.basename(f)).join(", ") + "); the kit's IN_FLIGHT_FACE names it and no .verify script selects the view's switch alone");
});
