// protects: src/modules/universe/utils/universeCamera.ts, src/modules/universe/UniverseCanvas.tsx
// writes: none
// universeCamera.ts hands on only what the lane takes from it (card-b-158-c-1745): its runtime exports are exactly
// attachPointerHandlers and createCamera, its only re-exports are attachPointerHandlers from universePointer and the type
// UniverseCamera from universeView, and UniverseCanvas.tsx still imports attachPointerHandlers, createCamera and type
// UniverseCamera from it. On the live dev app, signed in once, at 1440x900 and then 390x844, the page imports the module
// through Vite and lists its exports; the re-export statements are read from the source. Nothing is written.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CAMERA = path.join(REPO, "src/modules/universe/utils/universeCamera.ts");
const CANVAS = path.join(REPO, "src/modules/universe/UniverseCanvas.tsx");
const MODULE_URL = "/src/modules/universe/utils/universeCamera.ts";
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const WANT_RUNTIME = ["attachPointerHandlers", "createCamera"];
const WANT_VALUES = "attachPointerHandlers<-universePointer";
const WANT_TYPES = "UniverseCamera<-universeView";
const METHODS = ["easeToward", "track", "focusOn", "recenter", "refit"];

const names = (list) => list.split(",").map((s) => s.trim().split(/\s+as\s+/).pop()).filter(Boolean);

function reExports(source) {
  const values = [];
  const types = [];
  for (const m of source.matchAll(/export\s+(type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    const from = m[3].split("/").pop();
    for (const n of names(m[2])) (m[1] ? types : values).push(n + "<-" + from);
  }
  for (const m of source.matchAll(/export\s+\*\s*(?:as\s+\w+\s*)?from\s*['"]([^'"]+)['"]/g)) values.push("*<-" + m[1].split("/").pop());
  return { values: values.sort().join(","), types: types.sort().join(",") };
}

runCase(async (t) => {
  let source;
  let canvas;
  try { source = fs.readFileSync(CAMERA, "utf8"); } catch { return broken("src/modules/universe/utils/universeCamera.ts is not there"); }
  try { canvas = fs.readFileSync(CANVAS, "utf8"); } catch { return broken("src/modules/universe/UniverseCanvas.tsx is not there"); }
  const wrong = [];
  const re = reExports(source);
  if (re.values !== WANT_VALUES) wrong.push("universeCamera.ts re-exports values [" + re.values + "], want [" + WANT_VALUES + "]");
  if (re.types !== WANT_TYPES) wrong.push("universeCamera.ts re-exports types [" + re.types + "], want [" + WANT_TYPES + "]");
  const imports = [...canvas.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s*from\s*['"]@\/modules\/universe\/utils\/universeCamera['"]/g)];
  const taken = imports.flatMap((m) => names(m[2]).map((n) => (m[1] ? "type " : "") + n.replace(/^type\s+/, n.startsWith("type ") ? "" : ""))).join(",");
  for (const need of ["attachPointerHandlers", "createCamera", "UniverseCamera"]) {
    if (!imports.some((m) => names(m[2]).some((n) => n.replace(/^type\s+/, "") === need))) wrong.push("UniverseCanvas.tsx no longer imports " + need + " from universeCamera (it takes: " + (taken || "nothing") + ")");
  }
  const page = await withPage(t, { viewport: SIZES[0] });
  for (const viewport of SIZES) {
    const at = viewport.width + "x" + viewport.height;
    await page.setViewportSize(viewport);
    const seen = await page.evaluate(async ({ url, methods }) => {
      try {
        const mod = await import(url);
        const keys = Object.keys(mod).sort();
        const kinds = Object.fromEntries(keys.map((k) => [k, typeof mod[k]]));
        let missing = null;
        if (typeof mod.createCamera === "function") {
          const cam = mod.createCamera(1);
          missing = methods.filter((m) => typeof cam?.[m] !== "function");
        }
        return { keys, kinds, missing };
      } catch (error) {
        return { error: String(error?.message ?? error).split("\n")[0] };
      }
    }, { url: MODULE_URL, methods: METHODS });
    if (seen.error) { wrong.push(at + ": the page could not import " + MODULE_URL + " — " + seen.error); continue; }
    if (seen.keys.join(",") !== WANT_RUNTIME.join(",")) wrong.push(at + ": the module's runtime exports are [" + seen.keys.join(",") + "], want [" + WANT_RUNTIME.join(",") + "]");
    for (const k of WANT_RUNTIME) if (seen.kinds[k] !== "function") wrong.push(at + ": " + k + " is " + (seen.kinds[k] ?? "absent") + ", not a function");
    if (seen.missing && seen.missing.length) wrong.push(at + ": createCamera(1) lacks " + seen.missing.join(","));
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held("at 1440x900 and 390x844 universeCamera.ts exports at runtime only attachPointerHandlers and createCamera (a camera with " + METHODS.join("/") + "); it re-exports only attachPointerHandlers and type UniverseCamera, and UniverseCanvas.tsx still imports all three");
});
