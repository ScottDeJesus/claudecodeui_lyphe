// protects: src/shared/ui/hoopPainter.ts
// writes: none
//
// solder-core phase 4 (seam 7): the hoop's painter fills a Solder bead as a square of side 1.8 times the round bead's radius, centred
// where the round bead would stand, in Solder's colour (fallback 167, 231, 157), and every other bead stays a filled circle. The painter
// is imported in node over a recording canvas (no theme read, so the fallback colours), the reader's less-motion on so nothing sways;
// a slot whose beads are tube, tube, wire is painted beside the same slot with tube, solder, wire, and the middle bead compared.
import { existsSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TARGET = path.join(REPO, "src/shared/ui/hoopPainter.ts");
const firstLine = (e: unknown): string => String((e as Error)?.message ?? e).split("\n")[0];
const INK: Record<string, string> = { tube: "255,176,102", wire: "95,227,255", plasma: "185,162,255", mercury: "255,255,255", unknown: "149,157,166", solder: "167,231,157" };
const rgbOf = (style: string): string => { const m = String(style).replace(/\s/g, "").match(/^rgba?\((\d+),(\d+),(\d+)/); return m ? m.slice(1, 4).join(",") : String(style); };

class FakePath { ops: any[] = []; moveTo(x: number, y: number) { this.ops.push(["m", x, y]); } lineTo(x: number, y: number) { this.ops.push(["l", x, y]); } arc(x: number, y: number, r: number) { this.ops.push(["a", x, y, r]); } rect(x: number, y: number, w: number, h: number) { this.ops.push(["r", x, y, w, h]); } roundRect(x: number, y: number, w: number, h: number) { this.ops.push(["r", x, y, w, h]); } closePath() {} ellipse() {} quadraticCurveTo() {} bezierCurveTo() {} arcTo() {} addPath() {} }

function makeCtx(fills: any[]) {
  let ops: any[] = [];
  const state: any = { fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", globalAlpha: 1 };
  const grad = { addColorStop() {} };
  const methods: any = {
    beginPath() { ops = []; }, moveTo(x: number, y: number) { ops.push(["m", x, y]); }, lineTo(x: number, y: number) { ops.push(["l", x, y]); },
    arc(x: number, y: number, r: number) { ops.push(["a", x, y, r]); }, rect(x: number, y: number, w: number, h: number) { ops.push(["r", x, y, w, h]); },
    roundRect(x: number, y: number, w: number, h: number) { ops.push(["r", x, y, w, h]); }, ellipse(x: number, y: number, rx: number) { ops.push(["e", x, y, rx]); },
    fill(p?: any) { fills.push(p instanceof FakePath ? { style: rgbOf(state.fillStyle), ops: p.ops.slice(), path: true } : { style: rgbOf(state.fillStyle), ops: ops.slice() }); },
    fillRect(x: number, y: number, w: number, h: number) { fills.push({ style: rgbOf(state.fillStyle), ops: [["r", x, y, w, h]] }); },
    measureText() { return { width: 0, actualBoundingBoxAscent: 0, actualBoundingBoxDescent: 0 }; }, isPointInPath() { return false; }, isPointInStroke() { return false; },
    createLinearGradient() { return grad; }, createRadialGradient() { return grad; }, createConicGradient() { return grad; }, createPattern() { return grad; },
    getImageData() { return { data: new Uint8ClampedArray(4) }; }, getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
  };
  return new Proxy(state, { get(t: any, k: any) { if (k in methods) return methods[k]; if (k in t) return t[k]; return () => {}; }, set(t: any, k: any, v: any) { t[k] = v; return true; } });
}

/** A fill's shape: a lone arc is a circle; a rect, or moves and lines on a box's four corners, is a box. */
function shapeOf(ops: any[]) {
  if (ops.length === 1 && ops[0][0] === "a") return { kind: "circle", cx: ops[0][1], cy: ops[0][2], w: 2 * ops[0][3], h: 2 * ops[0][3], r: ops[0][3] };
  if (ops.length === 1 && ops[0][0] === "r") { const [, x, y, w, h] = ops[0]; return { kind: "box", cx: x + w / 2, cy: y + h / 2, w: Math.abs(w), h: Math.abs(h), r: NaN }; }
  const pts = ops.filter((o) => o[0] === "m" || o[0] === "l");
  if (pts.length >= 4 && pts.length === ops.length) {
    const xs = pts.map((p) => p[1]); const ys = pts.map((p) => p[2]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const onCorners = pts.every((p) => (Math.abs(p[1] - x0) < 0.01 || Math.abs(p[1] - x1) < 0.01) && (Math.abs(p[2] - y0) < 0.01 || Math.abs(p[2] - y1) < 0.01));
    if (onCorners) return { kind: "box", cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0, r: NaN };
  }
  return { kind: "other", cx: NaN, cy: NaN, w: NaN, h: NaN, r: NaN };
}

runCase(async () => {
  if (!existsSync(TARGET)) return broken("hoopPainter.ts is not on disk");
  (globalThis as any).Path2D = FakePath;
  let mod: any;
  try { mod = await import(pathToFileURL(TARGET).href); } catch (e) { return cannotRun("hoopPainter.ts would not load: " + firstLine(e)); }
  const slot = (id: string, beads: unknown[]) => ({ id, group: "g", groupName: null, title: id, words: "", state: "idle", edge: 0, beads, height: 1 });
  const paint = (front: unknown[]) => {
    const fills: any[] = [];
    const ctx = makeCtx(fills);
    const canvas: any = { width: 0, height: 0, style: {}, getContext: () => ctx, ownerDocument: { createElement: () => ({ width: 1, height: 1, getContext: () => makeCtx([]) }) } };
    const painter = mod.createHoopPainter(canvas);
    painter.resize(900, 420, 1);
    painter.setStill(true);
    painter.setSlots([slot("a", front), slot("b", ["plasma", "mercury", null]), slot("c", [])]);
    painter.frame(1000);
    return fills.filter((f) => !f.path).map((f) => ({ style: f.style, ...shapeOf(f.ops) })).filter((s) => s.kind !== "other" && s.w <= 14);
  };
  let ref: any[]; let got: any[];
  try { ref = paint(["tube", "tube", "wire"]); got = paint(["tube", "solder", "wire"]); } catch (e) { return broken("the painter threw while drawing: " + firstLine(e)); }
  const triple = (list: any[], a: string, c: string) => { for (let i = 0; i + 2 < list.length; i += 1) if (list[i].style === INK[a] && list[i + 2].style === INK[c]) return i; return -1; };
  const ri = triple(ref, "tube", "wire");
  if (ri < 0 || ref[ri + 1].kind !== "circle") return cannotRun("the reference slot's beads tube, tube, wire were not found as three filled circles");
  const round = ref[ri + 1];
  const wrong: string[] = [];
  const gi = triple(got, "tube", "wire");
  if (gi < 0) return broken("the slot with beads tube, solder, wire draws no tube and wire bead around a middle one");
  const mid = got[gi + 1];
  const said = mid.kind + " " + mid.w.toFixed(2) + "x" + mid.h.toFixed(2) + " in rgb(" + mid.style + ")";
  if (mid.style !== INK.solder) wrong.push("the solder bead is filled rgb(" + mid.style + "), not Solder's 167,231,157");
  if (mid.kind !== "box") wrong.push("the solder bead is a " + mid.kind + " (radius " + mid.r + "), not a square");
  else {
    if (Math.abs(mid.w - mid.h) > 0.02) wrong.push("the solder bead is " + mid.w + " by " + mid.h + ", not square");
    if (Math.abs(mid.w - 1.8 * round.r) > 0.02) wrong.push("the solder square's side is " + mid.w.toFixed(3) + ", not 1.8 x the round bead's radius " + round.r.toFixed(3));
    if (Math.abs(mid.cx - round.cx) > 0.02 || Math.abs(mid.cy - round.cy) > 0.02) wrong.push("the solder square is centred at " + mid.cx.toFixed(2) + "," + mid.cy.toFixed(2) + ", not where the round bead stands, " + round.cx.toFixed(2) + "," + round.cy.toFixed(2));
  }
  for (const [i, m] of [[gi, "tube"], [gi + 2, "wire"]] as const) if (got[i].kind !== "circle" || Math.abs(got[i].r - round.r) > 0.01) wrong.push(m + " bead beside solder is not a circle of radius " + round.r.toFixed(2));
  const oi = triple(got, "plasma", "unknown");
  if (oi < 0 || got[oi + 1].style !== INK.mercury) wrong.push("the slot with beads plasma, mercury and one of no model does not draw them in their own inks");
  else for (let i = oi; i < oi + 3; i += 1) if (got[i].kind !== "circle" || Math.abs(got[i].r - round.r) > 0.01) wrong.push("rgb(" + got[i].style + ") bead is not a circle of radius " + round.r.toFixed(2));
  if (got.some((s) => s.style === INK.solder && s.kind === "circle")) wrong.push("a round bead is still filled in Solder's colour");
  if (wrong.length > 0) return broken(wrong.join("; ") + " (drawn: " + said + ")");
  return held("the solder bead is a " + said + ", 1.8 x the round radius " + round.r.toFixed(3) + " on its centre; tube, wire, plasma, mercury and unknown stay circles");
});