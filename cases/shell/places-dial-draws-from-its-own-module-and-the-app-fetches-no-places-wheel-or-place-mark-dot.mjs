// protects: src/modules/project-workspace/places/PlacesDial.tsx, src/modules/project-workspace/places/PlacesWheel.tsx, src/modules/project-workspace/places/PlaceMarkDot.tsx, src/modules/project-workspace/PlacesMenu.tsx, src/modules/project-workspace/places/PlacesRail.tsx
// writes: none
// The places dial in a module of its own, and the retired wheel gone from what the app loads. On the live dev app, signed in
// once, at 1440x900 and then at 390x844, with the browser cache off: the page is loaded again and every request it makes is
// noted. A places dial (the rail's at the desk, the Menu button's at the phone), an svg.places-dial with two rings, its ticks
// and its core, must be drawn; src/modules/project-workspace/places/PlacesDial.tsx must have been fetched; and neither
// PlacesWheel.tsx (the wheel fa7c0a522 retired) nor PlaceMarkDot.tsx (its corner marks) may have been. One page walks both
// sizes (a second withPage in one process missed its identity answer, measured 2026-11-30). Nothing is written.
import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const PLACES = "/src/modules/project-workspace/places/";
const OWN = "PlacesDial.tsx";
const GONE = ["PlacesWheel.tsx", "PlaceMarkDot.tsx"];
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const SHELL_LIMIT_MS = 30000;
const DIAL_LIMIT_MS = 12000;

// The first drawn places dial on the page, its rings, ticks and core counted; null while none is drawn.
function drawnDial() {
  for (const svg of document.querySelectorAll("svg.places-dial")) {
    const box = svg.getBoundingClientRect();
    if (box.width < 4 || box.height < 4) continue;
    const style = getComputedStyle(svg);
    if (style.visibility === "hidden" || style.display === "none") continue;
    const ring = svg.querySelector(".places-dial-ring");
    return {
      rings: svg.querySelectorAll(".places-dial-ring").length,
      ticks: svg.querySelectorAll(".places-dial-ticks").length,
      core: svg.querySelectorAll(".places-dial-core").length,
      ringFill: ring ? getComputedStyle(ring).fill : null,
      w: Math.round(box.width),
    };
  }
  return null;
}

// Reload at this size and wait for the shell, then for a drawn dial. { cannot } when the shell never drew.
async function reloadAndFindDial(page, at) {
  await page.reload({ waitUntil: "domcontentloaded" });
  const shell = page.getByRole("button", { name: "Menu", exact: true }).or(page.locator("[data-place-name]")).first();
  await shell.waitFor({ state: "visible", timeout: SHELL_LIMIT_MS }).catch(() => undefined);
  if (!(await shell.isVisible().catch(() => false))) return { cannot: at + ": the reloaded page drew neither the Menu button nor a place at " + page.url() };
  const handle = await page.waitForFunction(drawnDial, null, { timeout: DIAL_LIMIT_MS }).catch(() => null);
  return { dial: handle ? await handle.jsonValue() : null };
}

async function atSize(page, viewport) {
  const at = viewport.width + "x" + viewport.height;
  await page.setViewportSize(viewport);
  const fetched = new Set();
  const note = (request) => {
    try { fetched.add(new URL(request.url()).pathname); } catch { /* a url that is not one is no module */ }
  };
  page.on("request", note);
  try {
    const found = await reloadAndFindDial(page, at);
    if (found.cannot) return found;
    if (![...fetched].some((p) => p.startsWith("/src/"))) return { cannot: at + ": the reload fetched no module under /src/, so the app is not served from source and its modules cannot be told apart" };
    const dial = found.dial;
    const places = [...fetched].filter((p) => p.startsWith(PLACES)).map((p) => p.slice(PLACES.length)).sort();
    const gone = GONE.filter((name) => places.includes(name));
    const faults = [];
    if (!dial) faults.push("no places dial was drawn");
    else if (dial.rings !== 2 || dial.ticks !== 1 || dial.core !== 1) faults.push("the dial drew " + dial.rings + " rings, " + dial.ticks + " ticks, " + dial.core + " cores (2, 1, 1 expected)");
    if (!places.includes(OWN)) faults.push(OWN + " was not fetched");
    if (gone.length) faults.push(gone.join(" and ") + " fetched");
    const seen = "places modules fetched: " + (places.join(", ") || "none");
    if (faults.length) return { bad: at + ": " + faults.join("; ") + " (" + seen + ")" };
    return { good: at + " drew the dial (" + dial.w + " px, 2 rings) from " + OWN + "; " + seen };
  } finally {
    page.off("request", note);
  }
}

runCase(async (t) => {
  const page = await withPage(t, { viewport: SIZES[0] });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  const bad = [];
  const good = [];
  for (const viewport of SIZES) {
    const r = await atSize(page, viewport);
    if (r.cannot) return cannotRun(r.cannot);
    if (r.bad) bad.push(r.bad); else good.push(r.good);
  }
  if (bad.length) return broken(bad.join(" | "));
  return held(good.join(" | "));
});
