// protects: server/modules/browser-use/index.ts, server/modules/browser-use/browser-use-runtime.ts, server/modules/browser-use/browser-use.service.ts, server/modules/cli/cli.module.ts
// writes: none
//
// The browser-use barrel re-exported getBrowserUseRuntime "for environment-mode regression coverage" that was deleted
// (1f636da39); the service imports the function from browser-use-runtime.js directly and nothing took it through the
// barrel (card b-158-c-1775). This case holds the cut: the barrel's source exports startBrowserUseMcp alone and no line
// of it names getBrowserUseRuntime or regression coverage; the loaded barrel's runtime exports are exactly
// startBrowserUseMcp; cli.module.ts still takes startBrowserUseMcp from it; no file under server/, scripts/ or .verify/
// takes getBrowserUseRuntime from it; browser-use.service.ts still imports getBrowserUseRuntime from
// ./browser-use-runtime.js, whose doc comment no longer names regression coverage. The signed-in app is opened at
// 1440x900 and then 390x844 and must draw its frame at each. BROWSER_USE_INDEX_FILE reads another copy of the barrel's
// source (the runtime import is always the live one). Nothing is written.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";
import { withPage } from "../lib/app.mjs";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const DIR = path.join(REPO, "server/modules/browser-use");
const LIVE = path.join(DIR, "index.ts");
const FILE = process.env.BROWSER_USE_INDEX_FILE || LIVE;
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const names = (list: string) => list.split(",").map((x) => x.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0].trim()).filter(Boolean);
const takes = (code: string, isBarrel: (spec: string) => boolean) => [
  ...[...code.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)].filter((m) => isBarrel(m[2])).flatMap((m) => names(m[1])),
  ...[...code.matchAll(/\{([^{}]*)\}\s*=\s*await\s+import\(\s*['"]([^'"]+)['"]\s*\)/g)].filter((m) => isBarrel(m[2])).flatMap((m) => names(m[1])),
];
const walk = (root: string) => fs.existsSync(root) ? (fs.readdirSync(root, { recursive: true }) as string[]).filter((f) => /\.(ts|tsx|js|mjs|cjs)$/.test(f) && !f.includes("node_modules")).map((f) => path.join(root, f)) : [];

runCase(async (t: any) => {
  if (!fs.existsSync(FILE)) return broken(FILE + ": the barrel is gone");
  const wrong: string[] = [];
  const raw = fs.readFileSync(FILE, "utf8");
  if (/getBrowserUseRuntime/.test(raw)) wrong.push("index.ts still names getBrowserUseRuntime");
  if (/regression coverage/i.test(raw)) wrong.push("index.ts still has a line naming regression coverage");
  const code = strip(raw);
  if (!/export\s+async\s+function\s+startBrowserUseMcp\b/.test(code)) wrong.push("index.ts no longer declares startBrowserUseMcp");
  const mod = await import(pathToFileURL(LIVE).href);
  const keys = Object.keys(mod).sort();
  if (keys.join() !== "startBrowserUseMcp") wrong.push("the loaded barrel exports {" + keys.join(",") + "} (want {startBrowserUseMcp})");
  let cli: string[] = [];
  for (const f of [...walk(path.join(REPO, "server")), ...walk(path.join(REPO, "scripts")), ...walk(path.join(REPO, ".verify"))]) {
    const isBarrel = (spec: string) => {
      if (!spec.startsWith(".")) return /browser-use\/index(\.js|\.ts)?$/.test(spec);
      const abs = path.resolve(path.dirname(f), spec).replace(/\.(js|ts)$/, "");
      return abs === path.join(DIR, "index") || abs === DIR;
    };
    const took = takes(strip(fs.readFileSync(f, "utf8")), isBarrel);
    if (!took.length) continue;
    const rel = path.relative(REPO, f);
    if (rel === "server/modules/cli/cli.module.ts") cli = took;
    if (took.includes("getBrowserUseRuntime")) wrong.push(rel + " takes getBrowserUseRuntime from the browser-use barrel");
  }
  if (!cli.includes("startBrowserUseMcp")) wrong.push("cli.module.ts no longer takes startBrowserUseMcp from the browser-use barrel (it takes: " + (cli.join(",") || "nothing") + ")");
  const svc = path.join(DIR, "browser-use.service.ts");
  const svcTakes = fs.existsSync(svc) ? takes(strip(fs.readFileSync(svc, "utf8")), (s) => /\/browser-use-runtime(\.js)?$/.test(s)) : [];
  if (!svcTakes.includes("getBrowserUseRuntime")) wrong.push("browser-use.service.ts no longer imports getBrowserUseRuntime from ./browser-use-runtime.js");
  const rt = path.join(DIR, "browser-use-runtime.ts");
  if (!fs.existsSync(rt)) wrong.push("browser-use-runtime.ts is gone");
  else if (/regression coverage/i.test(fs.readFileSync(rt, "utf8"))) wrong.push("browser-use-runtime.ts's doc still names regression coverage as a consumer");
  const page = await withPage(t, { viewport: SIZES[0] });
  for (const viewport of SIZES) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(400);
    const drawn = await page.evaluate(() => (document.querySelector("#root")?.childElementCount || 0) + ":" + document.body.innerText.trim().length);
    const [kids, text] = drawn.split(":").map(Number);
    if (!kids || !text) wrong.push("at " + viewport.width + "x" + viewport.height + " the signed-in app draws no frame (" + drawn + ")");
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held("the browser-use barrel exports startBrowserUseMcp alone and names neither getBrowserUseRuntime nor regression coverage; cli.module.ts still takes startBrowserUseMcp from it; nothing takes getBrowserUseRuntime from it; the service imports it from browser-use-runtime.js, whose doc names no regression coverage; the app draws at 1440x900 and 390x844");
});
