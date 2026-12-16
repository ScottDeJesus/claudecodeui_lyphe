// protects: src/shared/ui/HoopList.tsx, src/shared/constants.ts
// writes: none
//
// solder-core phase 4 (seam 7): a helper's bead under a list tile (HoopList's SlotTile) is a 3 px square for Solder and a circle of
// radius 1.5 for every other material, on one centre line at y 25.4, 5 px apart about x 20. HoopList is imported in node and drawn
// to static markup over two slots whose beads hold all five materials and one of no model.
import { existsSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TARGET = path.join(REPO, "src/shared/ui/HoopList.tsx");
const CONSTANTS = path.join(REPO, "src/shared/constants.ts");
const firstLine = (e: unknown): string => String((e as Error)?.message ?? e).split("\n")[0];
const attr = (a: string, k: string): number => { const m = a.match(new RegExp("(?:^|\\s)" + k + "=\"([^\"]*)\"")); return m ? Number(m[1]) : NaN; };
const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.011;
const slot = (id: string, beads: unknown[]) => ({ id, group: "g", groupName: null, title: "Thing " + id, words: "idle", state: "idle", edge: 0, beads, height: 1 });
const WANT: any[][] = [["solder", "tube", "wire"], ["plasma", "mercury", null]];

runCase(async () => {
  if (!existsSync(TARGET)) return broken("HoopList.tsx is not on disk");
  register("data:text/javascript," + encodeURIComponent("export async function load(url, context, next) { if (/\\.(css|svg|png)(\\?|$)/.test(url)) return { format: 'module', source: 'export default {}', shortCircuit: true }; return next(url, context); }"));
  (globalThis as any).window ??= globalThis;
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  let mod: any; let constants: any;
  try { mod = await import(pathToFileURL(TARGET).href); constants = await import(pathToFileURL(CONSTANTS).href); }
  catch (e) { return cannotRun("HoopList.tsx would not load: " + firstLine(e)); }
  const fill: Record<string, string> = constants.SUBAGENT_DOT_FILL;
  let html = "";
  try { html = renderToStaticMarkup(createElement(mod.HoopList, { slots: [slot("a", WANT[0]), slot("b", WANT[1])], label: "The board", onOpen: () => {} })); }
  catch (e) { return broken("HoopList threw: " + firstLine(e)); }
  const tiles = [...html.matchAll(/<svg[^>]*data-hoop-tile="[^"]*"[^>]*>([\s\S]*?)<\/svg>/g)].map((m) => m[1]);
  if (tiles.length !== 2) return broken("the list draws " + tiles.length + " tiles for 2 slots");
  const wrong: string[] = [];
  const seen: string[] = [];
  tiles.forEach((inner, t) => {
    const beads = [...inner.matchAll(/<(circle|rect)\b([^>]*?)\/?>/g)].map((m) => {
      const a = m[2];
      if (m[1] === "rect") { const w = attr(a, "width"); const h = attr(a, "height"); return { tag: "rect", a, w, h, cx: attr(a, "x") + w / 2, cy: attr(a, "y") + h / 2 }; }
      return { tag: "circle", a, w: attr(a, "r"), h: attr(a, "r"), cx: attr(a, "cx"), cy: attr(a, "cy") };
    }).filter((s) => near(s.cy, 25.4));
    if (beads.length !== 3) { wrong.push("tile " + t + " draws " + beads.length + " beads on y 25.4, not 3"); return; }
    beads.forEach((b, i) => {
      const material = WANT[t][i];
      const label = material ?? "unknown";
      const ink = material ? fill[material] : "var(--ink-muted)";
      if (!b.a.includes("fill:" + ink) && !b.a.includes("fill=\"" + ink + "\"")) wrong.push(label + " bead is not inked " + ink);
      if (!near(b.cx, 20 + (i - 1) * 5)) wrong.push(label + " bead's centre x is " + b.cx + ", not " + (20 + (i - 1) * 5));
      if (b.tag === "rect") {
        seen.push(label + " square " + b.w + "x" + b.h);
        if (material !== "solder") wrong.push(label + " bead is a square, not a circle of radius 1.5");
        else if (!near(b.w, 3) || !near(b.h, 3)) wrong.push("the solder square is " + b.w + "x" + b.h + ", not 3x3");
        const rx = attr(b.a, "rx");
        if (Number.isFinite(rx) && rx > 0.01) wrong.push("the solder square has rounded corners rx=" + rx);
      } else {
        seen.push(label + " circle r" + b.w);
        if (material === "solder") wrong.push("the solder bead is still a circle of radius " + b.w);
        else if (!near(b.w, 1.5)) wrong.push(label + " bead's radius is " + b.w + ", not 1.5");
      }
    });
  });
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the list's tiles draw " + seen.join(", ") + ", every centre on y 25.4, 5 px apart about x 20");
});