// protects: src/modules/project-workspace/places/PlacesDial.tsx, src/modules/project-workspace/context/PlacesContext.tsx, src/modules/project-workspace/places/PlacesRail.tsx, src/modules/project-workspace/PlacesMenu.tsx
// writes: none
// Every place has its own slot on its dial's ring, so the eye learns the angle, and a waiting place's bead sits where that dial
// draws its tick. Read at 390x844 (the menu's dial, then the drawer's rail-head dial the menu's press brings out) and at 1440x900
// (the rail head's dial, and the menu's when one draws): ticks are parsed from the ticks path, placed by ring (radius) and bearing.
// A BROKEN line names the dial and the source places it rides on, with the shared bearings.
import { broken, held, runCase } from "../lib/case.mjs";
import { withPage } from "../lib/app.mjs";

const SHELL_LIMIT_MS = 30000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const MENU_DIAL = "[data-places-menu] svg.places-dial";
const RAIL_DIAL = "[data-places-rail-head] svg.places-dial";
const SOURCES = {
  menu: "PlacesDial.tsx SLOT/OUTER_BEARINGS over PlacesContext.tsx places",
  rail: "PlacesDial.tsx SLOT over PlacesContext.tsx railPlaces, waiting handed on by PlacesRail.tsx",
};

/** One dial as data: its ticks (ring by radius, bearing in degrees) and its beads, or null when no such dial is in the page. */
async function readDial(page, selector) {
  return page.evaluate((sel) => {
    const svg = document.querySelector(sel);
    if (!svg) return null;
    const d = svg.querySelector(".places-dial-ticks")?.getAttribute("d") ?? "";
    const ticks = [...d.matchAll(/M([-\d.]+) ([-\d.]+)L([-\d.]+) ([-\d.]+)/g)].map((m) => {
      const x = (Number(m[1]) + Number(m[3])) / 2, y = (Number(m[2]) + Number(m[4])) / 2;
      return { x, y };
    });
    const beads = [...svg.querySelectorAll(".places-dial-bead")].map((c) => ({ x: Number(c.getAttribute("cx")), y: Number(c.getAttribute("cy")) }));
    return { ticks, beads };
  }, selector);
}

const place = ({ x, y }) => {
  const r = Math.hypot(x - 50, y - 50);
  const a = ((Math.atan2(x - 50, 50 - y) * 180) / Math.PI + 360) % 360;
  return { ring: r < 35.5 ? "inner" : "outer", r, a: Math.round(a * 10) / 10 % 360 };
};

/** What is wrong with one dial, as words; empty when it holds. */
function judge(label, dial) {
  const faults = [];
  const ticks = dial.ticks.map(place);
  if (ticks.length === 0) return [label + ": its ticks path holds no tick"];
  const seen = new Map();
  for (const t of ticks) {
    const key = t.ring + "@" + t.a.toFixed(1);
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  const shared = [...seen].filter(([, n]) => n > 1).map(([k, n]) => k + "x" + n);
  if (shared.length) faults.push(label + " (" + ticks.length + " ticks, " + seen.size + " distinct) shares bearings " + shared.join(", "));
  const angle = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  for (const b of dial.beads.map(place)) {
    const on = ticks.some((t) => t.ring === b.ring && Math.abs(t.r - b.r) < 1.5 && angle(t.a, b.a) < 0.6);
    if (!on) faults.push(label + " has a bead at " + b.ring + "@" + b.a.toFixed(1) + " where it draws no tick");
  }
  return faults;
}

async function phone(t) {
  const page = await withPage(t, { viewport: { width: 390, height: 844 } });
  const out = [];
  const menu = page.locator("[data-places-menu]:visible").first();
  await menu.waitFor({ state: "visible", timeout: SHELL_LIMIT_MS }).catch(() => undefined);
  await sleep(1500);
  const menuDial = await readDial(page, MENU_DIAL);
  if (menuDial === null) return { faults: ["at 390 no menu's dial was drawn"], said: [] };
  out.push(["390 menu's dial [" + SOURCES.menu + "]", menuDial]);
  await menu.click();
  await page.locator(RAIL_DIAL).first().waitFor({ state: "attached", timeout: 8000 }).catch(() => undefined);
  await sleep(800);
  const railDial = await readDial(page, RAIL_DIAL);
  if (railDial === null) return { faults: ["at 390 the menu's press brought out no drawer with a rail-head dial"], said: [] };
  out.push(["390 drawer's rail dial [" + SOURCES.rail + "]", railDial]);
  return { faults: out.flatMap(([l, d]) => judge(l, d)), said: out.map(([l, d]) => l.split(" [")[0] + " " + d.ticks.length + " ticks/" + d.beads.length + " beads") };
}

async function desk(t) {
  const page = await withPage(t, { viewport: { width: 1440, height: 900 } });
  await page.locator(RAIL_DIAL + ", " + MENU_DIAL).first().waitFor({ state: "attached", timeout: SHELL_LIMIT_MS }).catch(() => undefined);
  await sleep(1500);
  const out = [];
  const railDial = await readDial(page, RAIL_DIAL);
  if (railDial !== null) out.push(["1440 rail's dial [" + SOURCES.rail + "]", railDial]);
  const menuDial = await readDial(page, MENU_DIAL);
  if (menuDial !== null) out.push(["1440 menu's dial [" + SOURCES.menu + "]", menuDial]);
  if (out.length === 0) return { faults: ["at 1440 neither the rail head's dial nor the menu's dial was drawn"], said: [] };
  return { faults: out.flatMap(([l, d]) => judge(l, d)), said: out.map(([l, d]) => l.split(" [")[0] + " " + d.ticks.length + " ticks/" + d.beads.length + " beads") };
}

runCase(async (t) => {
  const a = await phone(t);
  const b = await desk(t);
  const faults = [...a.faults, ...b.faults];
  if (faults.length) return broken(faults.join("; "));
  return held("every dial gives each place its own ring bearing and every bead sits on its dial's tick: " + [...a.said, ...b.said].join(", "));
});