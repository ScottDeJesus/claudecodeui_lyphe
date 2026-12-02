// protects: src/modules/universe/utils/universeSky.ts, src/modules/universe/utils/universeStarfield.ts, src/modules/universe/UniverseCanvas.tsx
// writes: none
//
// universeSky.ts re-exports nothing: its `export type { SkyStar }` from universeStarfield had no importer (card
// b-158-c-1747, the operator's answer: cleared in this card), and no src file imports SkyStar from universeSky. It
// still imports type SkyStar from universeStarfield for its own use, and still exports createSky, which
// UniverseCanvas.tsx imports. On the live dev app, signed in once, at 1440x900 and then 390x844, the page imports
// the module through Vite and lists its exports; the export-from and import statements are read from the source.
// UNIVERSE_SKY_FILE reads another copy of the source (the runtime import is always the live one). Nothing is written.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";
import { withPage } from "../lib/app.mjs";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const SRC = path.join(REPO, "src");
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
// Comments out, so a re-export named in prose is never read as code ("//" after a ":" is a URL, kept).
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
// The names of one brace list: an export's outward name (after "as"), an import's source name (before it).
const names = (list, outward) => list.split(",").map((x) => x.trim().replace(/^type\s+/, "").split(/\s+as\s+/)).map((p) => (outward ? p[p.length - 1] : p[0]).trim()).filter(Boolean);
const reExports = (code) => [...code.matchAll(/export\s+(type\s+)?(\*|\{([^}]*)\})\s*from\s*['"]([^'"]+)['"]/g)].map((m) => ({ type: !!m[1], names: m[3] === undefined ? ["*"] : names(m[3], true), from: m[4] }));
const importsFrom = (code, tail) => [...code.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)].filter((m) => m[3].endsWith(tail)).flatMap((m) => names(m[2], false));
const srcFiles = () => fs.readdirSync(SRC, { recursive: true }).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => path.join(SRC, f));
// Every src file that imports from the module, with the names it takes.
const users = (tail) => srcFiles().map((f) => ({ file: path.relative(REPO, f), took: importsFrom(strip(fs.readFileSync(f, "utf8")), tail) })).filter((u) => u.took.length);
// The module as the live dev client serves it, imported by a signed-in page at each size; its export names.
async function runtimeExports(t, url) {
  const page = await withPage(t, { viewport: SIZES[0] });
  const seen = [];
  for (const viewport of SIZES) {
    await page.setViewportSize(viewport);
    const keys = await page.evaluate(async (u) => Object.keys(await import(u)).sort(), url + "?case=" + viewport.width);
    seen.push({ at: viewport.width + "x" + viewport.height, keys });
  }
  return seen;
}

const FILE = process.env.UNIVERSE_SKY_FILE || path.join(REPO, "src/modules/universe/utils/universeSky.ts");
const MODULE_URL = "/src/modules/universe/utils/universeSky.ts";

runCase(async (t) => {
  if (!fs.existsSync(FILE)) return broken(FILE + ": the file is gone");
  const code = strip(fs.readFileSync(FILE, "utf8"));
  const wrong = [];
  const re = reExports(code);
  if (re.length) wrong.push("universeSky.ts re-exports " + re.map((r) => (r.type ? "type " : "") + "{" + r.names.join(",") + "}<-" + r.from.split("/").pop()).join(" "));
  if (!importsFrom(code, "/universeStarfield").includes("SkyStar")) wrong.push("universeSky.ts no longer imports SkyStar from universeStarfield for its own use");
  const who = users("/universeSky");
  for (const u of who) if (u.took.includes("SkyStar")) wrong.push(u.file + " imports SkyStar from universeSky");
  const canvas = who.find((u) => u.file === "src/modules/universe/UniverseCanvas.tsx");
  if (!canvas?.took.includes("createSky")) wrong.push("UniverseCanvas.tsx no longer imports createSky from universeSky");
  for (const s of await runtimeExports(t, MODULE_URL)) {
    if (!s.keys.includes("createSky")) wrong.push("at " + s.at + " the module does not export createSky (it exports " + (s.keys.join(",") || "nothing") + ")");
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held("at 1440x900 and 390x844 universeSky.ts exports createSky and re-exports nothing; it imports type SkyStar from universeStarfield for itself, no src file takes SkyStar from it, and UniverseCanvas.tsx takes createSky");
});
