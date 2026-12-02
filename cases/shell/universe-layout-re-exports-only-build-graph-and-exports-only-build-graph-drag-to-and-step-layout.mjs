// protects: src/modules/universe/utils/universeLayout.ts, src/modules/universe/UniverseCanvas.tsx, src/modules/universe/utils/universeGraph.ts
// writes: none
//
// universeLayout.ts re-exports only buildGraph from universeGraph: applyDistance, applyGravity and the types
// UniverseGraphLink, UniverseGraphNode and UniverseGraphSource were re-exported from it and nothing imported them
// there (card b-158-c-1747). It still imports applyDistance and applyGravity for its own frame, its runtime exports
// are exactly buildGraph, dragTo and stepLayout, and UniverseCanvas.tsx still takes those three from it. On the live
// dev app, signed in once, at 1440x900 and then 390x844, the page imports the module through Vite and lists its
// exports; the re-export and import statements are read from the source. UNIVERSE_LAYOUT_FILE reads another copy of
// the source (the runtime import is always the live one). Nothing is written.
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

const FILE = process.env.UNIVERSE_LAYOUT_FILE || path.join(REPO, "src/modules/universe/utils/universeLayout.ts");
const MODULE_URL = "/src/modules/universe/utils/universeLayout.ts";
const WANT_RUNTIME = ["buildGraph", "dragTo", "stepLayout"];
const DROPPED = ["applyDistance", "applyGravity", "UniverseGraphLink", "UniverseGraphNode", "UniverseGraphSource"];

runCase(async (t) => {
  if (!fs.existsSync(FILE)) return broken(FILE + ": the file is gone");
  const code = strip(fs.readFileSync(FILE, "utf8"));
  const wrong = [];
  const re = reExports(code);
  const desc = re.map((r) => (r.type ? "type " : "") + "{" + r.names.join(",") + "}<-" + r.from.split("/").pop()).join(" ") || "none";
  const ok = re.length === 1 && !re[0].type && re[0].names.join() === "buildGraph" && re[0].from.endsWith("/universeGraph");
  if (!ok) wrong.push("universeLayout.ts re-exports " + desc + " (want only {buildGraph}<-universeGraph)");
  const own = importsFrom(code, "/universeGraph");
  for (const need of ["applyDistance", "applyGravity"]) if (!own.includes(need)) wrong.push("universeLayout.ts no longer imports " + need + " from universeGraph for its own use");
  const who = users("/universeLayout");
  for (const u of who) {
    const bad = u.took.filter((n) => DROPPED.includes(n));
    if (bad.length) wrong.push(u.file + " imports " + bad.join(",") + " from universeLayout");
  }
  const canvas = who.find((u) => u.file === "src/modules/universe/UniverseCanvas.tsx");
  for (const need of WANT_RUNTIME) if (!canvas?.took.includes(need)) wrong.push("UniverseCanvas.tsx no longer imports " + need + " from universeLayout (it takes: " + (canvas?.took.join(",") || "nothing") + ")");
  for (const s of await runtimeExports(t, MODULE_URL)) {
    if (s.keys.join() !== WANT_RUNTIME.join()) wrong.push("at " + s.at + " the module exports " + (s.keys.join(",") || "nothing"));
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held("at 1440x900 and 390x844 universeLayout.ts exports only buildGraph, dragTo and stepLayout; its one re-export is buildGraph from universeGraph, it imports applyDistance and applyGravity for itself, no src file takes a dropped name from it, and UniverseCanvas.tsx takes all three");
});
