// protects: src/modules/universe/utils/universeSky.ts
// writes: none
//
// card-b-153-c-1785: knip named SkyTokens (universeSky.ts:37) an exported type nothing imports. Commit c803520c4 dropped
// the export; the operator then chose "change it anyway", so the card's other cure lands: the alias goes. This case
// holds that cure: universeSky.ts (comments aside) names no SkyTokens, no other file under src/ declares one in its
// place, refresh(w, h, dpr, tokens), token(tokens, name) and paletteFrom(tokens) each type tokens as
// Record<string, string> or UniverseTokens, and token still answers 'transparent' for an unresolved name. The BROKEN
// line names each place that fails, with its line. UNIVERSE_SKY_FILE reads another copy of the file. Nothing is written.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const LIVE = path.join(REPO, "src/modules/universe/utils/universeSky.ts");
const FILE = process.env.UNIVERSE_SKY_FILE || LIVE;
const T = String.raw`(?:Record<\s*string\s*,\s*string\s*>|UniverseTokens)`;
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/(^|[^:])\/\/.*$/gm, "$1");
const lineOf = (code, idx) => code.slice(0, idx).split("\n").length;
const walk = (root) => fs.existsSync(root)
  ? fs.readdirSync(root, { recursive: true }).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => path.join(root, f))
  : [];

runCase(async () => {
  if (!fs.existsSync(FILE)) return broken("universeSky.ts is gone: " + FILE);
  const code = strip(fs.readFileSync(FILE, "utf8"));
  const wrong = [];
  for (const m of code.matchAll(/\bSkyTokens\b/g)) wrong.push("universeSky.ts:" + lineOf(code, m.index) + " names SkyTokens");
  const sigs = [
    ["refresh", new RegExp("\\brefresh\\s*\\(\\s*w\\s*:\\s*number\\s*,\\s*h\\s*:\\s*number\\s*,\\s*dpr\\s*:\\s*number\\s*,\\s*tokens\\s*:\\s*" + T + "\\s*\\)")],
    ["token", new RegExp("\\btoken\\s*=\\s*\\(\\s*tokens\\s*:\\s*" + T + "\\s*,\\s*name\\s*:\\s*string\\s*\\)")],
    ["paletteFrom", new RegExp("\\bfunction\\s+paletteFrom\\s*\\(\\s*tokens\\s*:\\s*" + T + "\\s*\\)")],
  ];
  for (const [n, re] of sigs) if (!re.test(code)) wrong.push(n + " does not type tokens as Record<string, string> or UniverseTokens");
  if (!/tokens\s*\[\s*name\s*\]\s*\?\?\s*'transparent'/.test(code)) wrong.push("token no longer answers 'transparent' for an unresolved name");
  for (const f of walk(path.join(REPO, "src"))) {
    if (f === LIVE) continue;
    const c = strip(fs.readFileSync(f, "utf8"));
    const m = c.match(/\b(?:type|interface)\s+SkyTokens\b/);
    if (m) wrong.push(path.relative(REPO, f) + ":" + lineOf(c, m.index) + " declares SkyTokens");
  }
  if (wrong.length) return broken(("SkyTokens alias kept or token readers changed — " + wrong.join("; ")).slice(0, 390));
  return held("universeSky.ts and src/ name no SkyTokens; refresh, token and paletteFrom type tokens as Record<string, string> or UniverseTokens; token still answers 'transparent'");
});
