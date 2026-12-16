// protects: src/modules/companion/utils/solderMaterial.ts
// writes: none
// Promise: the flat board drawn without WebGL keeps its floors at a small core (a bead never under 2.6 px across, the LED never
// under 3.4 px, copper never under 1.5 px wide) and is lit by the LED value it is handed.
// drawSolderFlat is run over a recording 2D context and a recording Path2D; nothing is drawn to a screen.
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = path.join(REPO, "src/modules/companion/utils/solderMaterial.ts");

type Call = { k: string; a: any[]; lineWidth: number; fill: unknown; stroke: unknown };
let log: Call[] = [];
const rec = (state: Record<string, any>) => new Proxy(state, {
  get(t, k: any) {
    if (k in t) return t[k];
    if (typeof k !== "string") return undefined;
    if (k.startsWith("create") && k.endsWith("Gradient")) return (...a: any[]) => { const g = { stops: [] as any[], addColorStop: (o: number, c: string) => g.stops.push([o, c]) }; log.push({ k, a, lineWidth: t.lineWidth, fill: g.stops, stroke: null }); return g; };
    if (k === "measureText") return () => ({ width: 0 });
    return (...a: any[]) => { log.push({ k, a, lineWidth: t.lineWidth, fill: JSON.stringify(t.fillStyle), stroke: JSON.stringify(t.strokeStyle) }); };
  },
  set(t, k: any, v) { t[k] = v; return true; },
});
(globalThis as any).Path2D = class { constructor() { return rec({ __path: true }); } };
const ctx = () => rec({ lineWidth: 1, fillStyle: "#000", strokeStyle: "#000", globalAlpha: 1, lineCap: "butt", lineJoin: "miter", shadowBlur: 0, shadowColor: "transparent", globalCompositeOperation: "source-over" });

const BASE = { rms: 0, speak: 0, listen: 0, work: 0, t: 1.3, drive: 0, low: 0, azimuth: 0, clock: 2.1, led: 0.6, mask: [34, 163, 91], copper: [232, 147, 90], lamp: [200, 245, 138] };
const FRAMES: Record<string, typeof BASE> = {
  rest: BASE, listen: { ...BASE, listen: 1, led: 0.92 }, speak: { ...BASE, speak: 1, rms: 0.6, led: 0.8 }, work: { ...BASE, work: 1, drive: 0.7, led: 1 },
};

runCase(async () => {
  if (!existsSync(FILE)) return broken("src/modules/companion/utils/solderMaterial.ts is not on disk");
  const m: any = await import(pathToFileURL(FILE).href);
  if (typeof m.drawSolderFlat !== "function") return broken("drawSolderFlat is not exported");
  const wrong: string[] = [];
  let arcs = 0;
  for (const radius of [8, 12, 20, 28]) for (const [name, frame] of Object.entries(FRAMES)) {
    log = [];
    m.drawSolderFlat(ctx(), 64, 64, radius, frame);
    for (const c of log) {
      if (c.k === "arc" || c.k === "ellipse") {
        arcs++;
        const r = c.k === "arc" ? c.a[2] : Math.min(c.a[2], c.a[3]);
        if (r < 1.3 - 1e-9) wrong.push(`${name} @${radius}px: ${c.k} of radius ${r.toFixed(2)}`);
      }
    }
    const thin = log.filter((c) => c.k === "stroke" && c.lineWidth < 1.5 - 1e-9).length;
    if (thin > 1) wrong.push(`${name} @${radius}px: ${thin} strokes under 1.5 px`);
  }
  if (!arcs) wrong.push("no arc or ellipse drawn at any small radius (no round bead or LED to measure)");
  const draw = (led: number) => { log = []; m.drawSolderFlat(ctx(), 64, 64, 43, { ...BASE, led }); return JSON.stringify(log); };
  if (draw(0) === draw(1)) wrong.push("led 0 and led 1 draw the same board");
  if (wrong.length) return broken(`drawSolderFlat: ${[...new Set(wrong)].slice(0, 6).join("; ")}`);
  return held(`drawSolderFlat: ${arcs} arcs over 16 small boards, none under 1.3 px radius; at most the outline under 1.5 px; led 0 and 1 draw apart`);
});