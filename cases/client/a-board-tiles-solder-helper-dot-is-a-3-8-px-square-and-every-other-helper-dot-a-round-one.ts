// protects: src/modules/sidebar/board/SessionTile.tsx, src/shared/constants.ts, src/modules/sidebar/utils/simpleChatMarks.ts, src/shared/modelLabels.ts
// writes: none
//
// solder-core phase 4 (seam 7, design.md decision 12): a helper's dot under a board tile's plate is a square for Solder and a circle
// for every other material. SessionTile is imported in node and drawn to static markup over the dots subagentDots dresses from five
// real model names and one agent of no model; each shape of the tile's subagents group is read back with its centre, extent and ink.
import { existsSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TARGET = path.join(REPO, "src/modules/sidebar/board/SessionTile.tsx");
const MARKS = path.join(REPO, "src/modules/sidebar/utils/simpleChatMarks.ts");
const CONSTANTS = path.join(REPO, "src/shared/constants.ts");
const NAMES = ["qwen4-35b-a3b-abliterated", "claude-opus-5-5", "claude-haiku-5-5", "claude-sonnet-5-5", "claude-fable-5-2", ""];
const WANT = ["solder", "tube", "wire", "plasma", "mercury", null];
const firstLine = (e: unknown): string => String((e as Error)?.message ?? e).split("\n")[0];
const attr = (a: string, k: string): number => { const m = a.match(new RegExp("(?:^|\\s)" + k + "=\"([^\"]*)\"")); return m ? Number(m[1]) : NaN; };
const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.011;

runCase(async () => {
  if (!existsSync(TARGET)) return broken("SessionTile.tsx is not on disk");
  register("data:text/javascript," + encodeURIComponent("export async function load(url, context, next) { if (/\\.(css|svg|png)(\\?|$)/.test(url)) return { format: 'module', source: 'export default {}', shortCircuit: true }; return next(url, context); }"));
  (globalThis as any).window ??= globalThis;
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  let tile: any; let marks: any; let constants: any;
  try { tile = await import(pathToFileURL(TARGET).href); marks = await import(pathToFileURL(MARKS).href); constants = await import(pathToFileURL(CONSTANTS).href); }
  catch (e) { return cannotRun("SessionTile.tsx or its helpers would not load: " + firstLine(e)); }
  const dots: any[] = marks.subagentDots(true, NAMES);
  if (JSON.stringify(dots) !== JSON.stringify(WANT)) return broken("subagentDots dresses the five names and a nameless agent as " + JSON.stringify(dots) + ", not " + JSON.stringify(WANT));
  const fill: Record<string, string> = constants.SUBAGENT_DOT_FILL;
  let html = "";
  try { html = renderToStaticMarkup(createElement(tile.SessionTile, { marks: { awaitingInput: false, unread: false, running: false, subagents: true }, subagents: dots, isAsleep: false })); }
  catch (e) { return broken("SessionTile threw: " + firstLine(e)); }
  const group = html.match(/<g[^>]*data-tile-mark="subagents"[^>]*>([\s\S]*?)<\/g>/);
  if (!group) return broken("the tile draws no subagents group: " + html.slice(0, 160));
  const shapes = [...group[1].matchAll(/<(circle|rect)\b([^>]*?)\/?>/g)].map((m) => ({ tag: m[1], a: m[2] }));
  if (shapes.length !== dots.length) return broken("the tile draws " + shapes.length + " helper shapes for " + dots.length + " helpers");
  const wrong: string[] = [];
  const seen: string[] = [];
  const xs: number[] = [];
  shapes.forEach((s, i) => {
    const material = dots[i];
    const label = material ?? "unknown";
    const ink = material ? fill[material] : "var(--ink-muted)";
    if (!s.a.includes("fill:" + ink) && !s.a.includes("fill=\"" + ink + "\"")) wrong.push(label + " dot is not inked " + ink);
    let cx = NaN; let cy = NaN;
    if (s.tag === "rect") {
      const w = attr(s.a, "width"); const h = attr(s.a, "height");
      cx = attr(s.a, "x") + w / 2; cy = attr(s.a, "y") + h / 2;
      seen.push(label + " square " + w + "x" + h);
      if (material !== "solder") wrong.push(label + " dot is drawn as a square, not a circle of radius 1.9");
      else if (!near(w, 3.8) || !near(h, 3.8)) wrong.push("the solder square is " + w + "x" + h + ", not 3.8x3.8");
      const rx = attr(s.a, "rx");
      if (material === "solder" && Number.isFinite(rx) && rx > 0.01) wrong.push("the solder square has rounded corners rx=" + rx);
    } else {
      const r = attr(s.a, "r");
      cx = attr(s.a, "cx"); cy = attr(s.a, "cy");
      seen.push(label + " circle r" + r);
      if (material === "solder") wrong.push("the solder dot is still a circle of radius " + r);
      else if (!near(r, 1.9)) wrong.push(label + " dot's radius is " + r + ", not 1.9");
    }
    if (!near(cy, 39)) wrong.push(label + " dot's centre stands at y " + cy + ", not 39");
    xs.push(cx);
  });
  const step = xs.length > 1 ? xs[1] - xs[0] : 0;
  xs.forEach((x, i) => { if (!near(x, 33 + (i - (xs.length - 1) / 2) * step)) wrong.push("dot " + i + "'s centre x " + x + " is off the row's even spacing about 33"); });
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the tile draws " + seen.join(", ") + ", every centre on y 39, evenly spaced about x 33");
});