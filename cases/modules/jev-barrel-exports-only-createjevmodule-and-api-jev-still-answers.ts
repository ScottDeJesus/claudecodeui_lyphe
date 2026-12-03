// protects: server/modules/jev/index.ts, server/index.ts, server/modules/jev/jev.module.ts, server/modules/jev/jev.routes.ts, server/modules/jev/jev.service.ts
// writes: none
//
// server/modules/jev/index.ts is the barrel server/index.ts mounts the Jev lane through: it exports createJevModule alone.
// It also re-exported createJevService and the types JevRange, JevResult and JevService from ./jev.service.js, and
// nothing took them from it (card b-158-c-1769): jev.module.ts and jev.routes.ts import them from ./jev.service.js.
// This case reads the barrel's export statements from source (JEV_INDEX_FILE reads another copy), loads the live barrel
// under tsx for its runtime export names, reads every server file importing the barrel for the names it takes, then opens
// the signed-in app at 1440x900 and 390x844: the app must draw its frame at each and /api/jev/summary must answer, neither
// 404 (the lane unmounted) nor 5xx. Nothing is written.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";
import { withPage } from "../lib/app.mjs";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const LIVE = path.join(REPO, "server/modules/jev/index.ts");
const FILE = process.env.JEV_INDEX_FILE || LIVE;
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const DROPPED = ["createJevService", "JevRange", "JevResult", "JevService"];
const JEV_PATH = "/api/jev/summary";
const TOKEN_KEY = "auth-token";
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const names = (list: string) => list.split(",").map((x) => x.trim().replace(/^type\s+/, "").split(/\s+as\s+/)).map((p) => p[p.length - 1].trim()).filter(Boolean);
const serverFiles = () => (fs.readdirSync(path.join(REPO, "server"), { recursive: true }) as string[]).filter((f) => /\.(ts|tsx|js|mjs)$/.test(f) && !f.includes("node_modules")).map((f) => path.join(REPO, "server", f));

runCase(async (t: any) => {
  if (!fs.existsSync(FILE)) return broken(FILE + ": the barrel is gone");
  const wrong: string[] = [];
  const code = strip(fs.readFileSync(FILE, "utf8"));
  const exported = [...code.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}/g)].flatMap((m) => names(m[1]));
  if (/export\s+\*/.test(code)) wrong.push("the barrel has an export *");
  if (exported.join() !== "createJevModule") wrong.push("the barrel exports {" + exported.join(",") + "} (want {createJevModule})");
  const mod = await import(pathToFileURL(LIVE).href);
  const keys = Object.keys(mod).sort();
  if (keys.join() !== "createJevModule") wrong.push("the loaded barrel exports " + keys.join(","));
  if (typeof mod.createJevModule !== "function") wrong.push("the loaded barrel's createJevModule is not a function");
  let entry: string[] | null = null;
  for (const f of serverFiles()) {
    const src = strip(fs.readFileSync(f, "utf8"));
    for (const m of src.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) {
      if (!/modules\/jev(\/index(\.js|\.ts)?)?$/.test(m[2])) continue;
      const took = m[1].split(",").map((x) => x.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0].trim()).filter(Boolean);
      const rel = path.relative(REPO, f);
      if (rel === "index.ts" || rel === "server/index.ts" || rel === path.join("server", "index.ts") || f === path.join(REPO, "server/index.ts")) entry = took;
      const bad = took.filter((n) => DROPPED.includes(n));
      if (bad.length) wrong.push(rel + " imports " + bad.join(",") + " from the jev barrel");
    }
  }
  if (!entry?.includes("createJevModule")) wrong.push("server/index.ts no longer imports createJevModule from the jev barrel");
  const page = await withPage(t, { viewport: SIZES[0] });
  const said: string[] = [];
  for (const viewport of SIZES) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(400);
    const got = await page.evaluate(async ([p, k]) => {
      const kids = document.querySelector("#root")?.childElementCount || 0;
      const text = document.body.innerText.trim().length;
      let status = 0;
      try { const tok = localStorage.getItem(k); status = (await fetch(p, { headers: tok ? { Authorization: "Bearer " + tok } : {} })).status; } catch { status = -1; }
      return { kids, text, status };
    }, [JEV_PATH, TOKEN_KEY]);
    const size = viewport.width + "x" + viewport.height;
    if (!got.kids || !got.text) wrong.push("at " + size + " the signed-in app draws no frame");
    if (got.status === 404 || got.status >= 500 || got.status <= 0) wrong.push("at " + size + " " + JEV_PATH + " answers " + got.status);
    said.push(size + " " + JEV_PATH + " " + got.status);
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held("the jev barrel exports only createJevModule in source and loaded; server/index.ts takes it; no file takes the dropped names; " + said.join(", "));
});
