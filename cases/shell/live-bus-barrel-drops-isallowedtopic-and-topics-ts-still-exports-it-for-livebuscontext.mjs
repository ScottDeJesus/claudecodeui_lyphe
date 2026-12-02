// protects: src/modules/live-bus/index.ts, src/modules/live-bus/topics.ts, src/modules/live-bus/context/LiveBusContext.tsx
// writes: none
//
// The live-bus barrel no longer re-exports isAllowedTopic: nothing took it from there (card b-158-c-1766). Its runtime
// exports are exactly LiveBusProvider, useLiveBus, useLiveTopic and the five *_ALL_TOPIC names; no src file imports
// isAllowedTopic from the barrel; topics.ts still exports isAllowedTopic and LiveBusContext.tsx still imports it from
// topics; the header no longer says "the topic vocabulary every one of them asks". On the live dev app, signed in once,
// at 1440x900 and then 390x844, the page imports the barrel through Vite and lists its exports; the statements are read
// from the source. LIVE_BUS_INDEX_FILE reads another copy of the barrel's source (the runtime import is always the live
// one). Nothing is written.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";
import { withPage } from "../lib/app.mjs";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const SRC = path.join(REPO, "src");
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const names = (list, outward) => list.split(",").map((x) => x.trim().replace(/^type\s+/, "").split(/\s+as\s+/)).map((p) => (outward ? p[p.length - 1] : p[0]).trim()).filter(Boolean);
const reExported = (code) => [...code.matchAll(/export\s+(type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)].flatMap((m) => names(m[2], true));
const importsFrom = (code, test) => [...code.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)].filter((m) => test(m[3])).flatMap((m) => names(m[2], false));
const srcFiles = () => fs.readdirSync(SRC, { recursive: true }).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => path.join(SRC, f));
const isBarrel = (from) => /(^|\/)modules\/live-bus(\/index(\.ts)?)?$/.test(from) || /^\.\.?(\/\.\.)*\/live-bus(\/index)?$/.test(from);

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

const FILE = process.env.LIVE_BUS_INDEX_FILE || path.join(REPO, "src/modules/live-bus/index.ts");
const TOPICS = path.join(REPO, "src/modules/live-bus/topics.ts");
const CONTEXT = path.join(REPO, "src/modules/live-bus/context/LiveBusContext.tsx");
const MODULE_URL = "/src/modules/live-bus/index.ts";
const WANT = ["DISPATCHER_ALL_TOPIC", "LiveBusProvider", "RND_ALL_TOPIC", "ROADMAP_ALL_TOPIC", "SOULS_ALL_TOPIC", "UNIVERSE_ALL_TOPIC", "useLiveBus", "useLiveTopic"];

runCase(async (t) => {
  for (const f of [FILE, TOPICS, CONTEXT]) if (!fs.existsSync(f)) return broken(f + ": the file is gone");
  const raw = fs.readFileSync(FILE, "utf8");
  const code = strip(raw);
  const wrong = [];
  const re = reExported(code).sort();
  if (re.join() !== WANT.join()) wrong.push("index.ts re-exports " + (re.join(",") || "nothing") + " (want " + WANT.join(",") + ")");
  if (/every one of them asks/.test(raw)) wrong.push("index.ts's header still says the topic vocabulary every one of them asks");
  if (!/export\s+function\s+isAllowedTopic\b/.test(strip(fs.readFileSync(TOPICS, "utf8")))) wrong.push("topics.ts no longer exports isAllowedTopic");
  if (!importsFrom(strip(fs.readFileSync(CONTEXT, "utf8")), (f) => /live-bus\/topics$/.test(f)).includes("isAllowedTopic")) wrong.push("LiveBusContext.tsx no longer imports isAllowedTopic from topics");
  for (const f of srcFiles()) {
    if (f === FILE || f.endsWith("/live-bus/index.ts")) continue;
    if (importsFrom(strip(fs.readFileSync(f, "utf8")), isBarrel).includes("isAllowedTopic")) wrong.push(path.relative(REPO, f) + " imports isAllowedTopic from the barrel");
  }
  for (const s of await runtimeExports(t, MODULE_URL)) {
    if (s.keys.join() !== WANT.join()) wrong.push("at " + s.at + " the barrel exports " + (s.keys.join(",") || "nothing"));
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held("at 1440x900 and 390x844 the live-bus barrel exports only LiveBusProvider, useLiveBus, useLiveTopic and the five topic names; no src file takes isAllowedTopic from it, topics.ts exports it and LiveBusContext.tsx imports it from topics, and the header is reworded");
});
