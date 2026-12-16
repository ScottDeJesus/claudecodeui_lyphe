// protects: src/modules/companion/utils/astrolabeInstrument.ts, src/modules/companion/utils/solderMaterial.ts
// writes: none
// Promise: the instrument wears Solder as its fifth material through splice lines only — its weights, its four uniforms, the
// shader's square, shade, day wash and halo — and its no-WebGL stand-in draws the flat board for solder and drawChromeCore for
// the other four. Read from source: the fragment is not exported and the instrument needs a browser to run.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = path.join(REPO, "src/modules/companion/utils/astrolabeInstrument.ts");
const flat = (s: string) => s.replace(/\s+/g, " ");

runCase(async () => {
  if (!existsSync(FILE)) return broken("astrolabeInstrument.ts is not on disk");
  const src = readFileSync(FILE, "utf8");
  const one = flat(src);
  const wrong: string[] = [];
  const mats = src.match(/const MATERIALS[^=]*=\s*\[([^\]]*)\]/);
  const list = mats ? mats[1].split(",").map((w) => w.trim().replace(/['"]/g, "")).filter(Boolean) : [];
  if (list.join(",") !== "mercury,tube,wire,plasma,solder") wrong.push(`MATERIALS is [${list.join(", ")}]`);
  const uni = src.match(/const CORE_UNIFORMS\s*=\s*\[([^\]]*)\]/);
  for (const u of ["uW5", "uSq", "uLed", "uRun"]) if (!uni || !new RegExp(`['"]${u}['"]`).test(uni[1])) wrong.push(`CORE_UNIFORMS lacks ${u}`);
  for (const name of ["SOLDER_GLSL_UNIFORMS", "SOLDER_GLSL_SQUARE", "SOLDER_GLSL_SHADE"]) if (!one.includes("${" + name + "}")) wrong.push(`the fragment does not take \${${name}}`);
  for (const line of [
    "if (uSq > 0.003) d += uSq * (sqR(n) - 1.0);",
    "if (uW5 > 0.002) c += uW5 * shSolder(n, r, ndv, pos, sn, pl, cr);",
    "(1.0 - 0.7 * uW5)",
    "mix(rl, rq, uSq)",
    "materialWeights.slice(0, 4)",
    "uW5: materialWeights[4]",
  ]) if (!one.includes(flat(line))) wrong.push(`no ${line}`);
  if (!/uSq:\s*materialWeights\[4\]\s*\*\s*\(1 - 0\.3 \*/.test(src)) wrong.push("uSq is not materialWeights[4] * (1 - 0.3 * think)");
  if (!/uRun:\s*reducedMotion\(\)\s*\?\s*-1\s*:/.test(src)) wrong.push("uRun is not -1 under reducedMotion()");
  if (!/uLed:\s*solderLed\(/.test(src)) wrong.push("uLed is not solderLed's answer");
  if (/\buOff\b|solderOff/.test(src)) wrong.push("it carries uOff or solderOff");
  const stand = one.match(/if \(!core \|\| core\.lost\(\)\)(.{0,240})/);
  const body = stand ? stand[1] : "";
  if (!/material === ['"]solder['"]\)?\s*\{?\s*drawSolderFlat\(fctx, cx, cy, R,/.test(body) || !/else\s*\{?\s*drawChromeCore\(fctx, cx, cy, R\)/.test(body))
    wrong.push(`the no-WebGL line reads: ${stand ? stand[0].slice(0, 160) : "(not found)"}`);
  if (wrong.length) return broken(`astrolabeInstrument.ts: ${wrong.join("; ")}`);
  return held("astrolabeInstrument.ts: five materials with solder fifth, four solder uniforms, the six splice lines in the fragment and frame, no uOff, and the stand-in draws drawSolderFlat for solder else drawChromeCore");
});