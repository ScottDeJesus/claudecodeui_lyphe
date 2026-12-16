// protects: src/modules/companion/utils/solderMaterial.ts
// writes: none
// Promise: the solder LED is one arithmetic for both paths; under reduced motion it is still (0.92 while listening, 0.6
// otherwise); the run along the copper wraps by the mock's formula; the module stands alone, with no not-answering proposal.
// The module is imported on its own through tsx: it must import nothing from the instrument file.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = path.join(REPO, "src/modules/companion/utils/solderMaterial.ts");

const ZERO = { think: 0, read: 0, write: 0, speak: 0, listen: 0, energy: 0, drive: 0 };
const STATES: Record<string, typeof ZERO> = {
  rest: { ...ZERO }, listen: { ...ZERO, listen: 1 }, speak: { ...ZERO, speak: 1, energy: 0.5 },
  think: { ...ZERO, think: 1, drive: 0.4 }, read: { ...ZERO, read: 1 }, write: { ...ZERO, write: 1, drive: 1 },
};

runCase(async () => {
  if (!existsSync(FILE)) return broken("src/modules/companion/utils/solderMaterial.ts is not on disk");
  const src = readFileSync(FILE, "utf8");
  const wrong: string[] = [];
  if (/from\s+['"][^'"]*astrolabeInstrument['"]/.test(src)) wrong.push("it imports from astrolabeInstrument");
  if (/\buOff\b|solderOff/.test(src)) wrong.push("it carries uOff or solderOff");
  const m: any = await import(pathToFileURL(FILE).href);
  if (typeof m.solderLed !== "function" || typeof m.advanceSolderRun !== "function") return broken("solderLed or advanceSolderRun is not exported");
  if (m.SOLDER_GLSL_UNIFORMS !== "uniform float uW5, uSq, uLed, uRun;") wrong.push(`SOLDER_GLSL_UNIFORMS reads ${JSON.stringify(m.SOLDER_GLSL_UNIFORMS)}`);
  if (typeof m.SOLDER_GLSL_SQUARE !== "string" || !/sqR\s*\(/.test(m.SOLDER_GLSL_SQUARE) || !m.SOLDER_GLSL_SQUARE.includes("0.86")) wrong.push("SOLDER_GLSL_SQUARE holds no sqR at 0.86");
  if (typeof m.SOLDER_GLSL_SHADE !== "string" || !/vec3\s+shSolder\s*\(/.test(m.SOLDER_GLSL_SHADE)) wrong.push("SOLDER_GLSL_SHADE defines no shSolder");
  const clocks = Array.from({ length: 201 }, (_, i) => i * 0.05);
  for (const [name, env] of Object.entries(STATES)) {
    const want = name === "listen" ? 0.92 : 0.6;
    const calm = clocks.map((c) => m.solderLed(env, c, true));
    const off = calm.find((v: number) => Math.abs(v - want) > 1e-9);
    if (off !== undefined) wrong.push(`calm ${name} reads ${off}, want ${want} at every clock`);
    const live = clocks.map((c) => m.solderLed(env, c, false));
    const bad = live.find((v: number) => !Number.isFinite(v) || v < 0 || v > 1);
    if (bad !== undefined) wrong.push(`uncalm ${name} reads ${bad}, outside 0..1`);
  }
  const rest = clocks.map((c) => m.solderLed(STATES.rest, c, false));
  if (Math.max(...rest) - Math.min(...rest) < 0.05) wrong.push("the uncalm LED at rest does not breathe");
  const step = m.advanceSolderRun(0.9, 0.5, 0.3, 0.5, 1);
  if (Math.abs(step - 0.3) > 1e-9) wrong.push(`advanceSolderRun(0.9, 0.5, 0.3, 0.5, 1) = ${step}, want 0.3`);
  if (m.advanceSolderRun(0.42, 0.5, 1, 1, 0) !== 0.42) wrong.push("a rate of 0 moves the run");
  let run = 0;
  for (let i = 0; i < 500; i++) { run = m.advanceSolderRun(run, 0.016 * (i % 7), (i % 5) / 4, (i % 3) / 2, 1 + (i % 2)); if (!(run >= 0 && run < 1)) { wrong.push(`run left 0..1: ${run}`); break; } }
  if (wrong.length) return broken(`solderMaterial.ts: ${wrong.join("; ")}`);
  return held("solderMaterial.ts: calm LED 0.92 listening / 0.6 else at 201 clocks in six states; uncalm in 0..1 and breathing; run wraps by the formula; no instrument import, no uOff");
});