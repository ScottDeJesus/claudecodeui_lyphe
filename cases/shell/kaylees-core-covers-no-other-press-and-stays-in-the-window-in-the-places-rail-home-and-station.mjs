// protects: src/modules/companion/CompanionCore.tsx, src/modules/project-workspace/places/PlacesRail.tsx, src/modules/project-workspace/context/PlacesContext.tsx, src/modules/project-workspace/home/WorkspaceHome.tsx, src/modules/station/StationKaylee.tsx, src/modules/accounts/AccountWeekRing.tsx, src/modules/project-workspace/places/places.css
// writes: none
//
// Card c-1552: in the Places rail at 1440x900 the station core's invisible account band (CompanionCore mounts a pressable
// AccountWeekRing, 2*(accountRadius+7) px, round a 56 px unlayered core) stood in front of the rail's Show names and ran
// past the window's left edge. Kaylee's core (CompanionCore) is drawn in three places: the Places rail's foot
// (PlacesRail.tsx: on every page but the home, the station and Autopilot's At work, here Autopilot's Bugs, and in a phone's Places drawer), the
// sessions home's foot (WorkspaceHome.tsx) and her station (StationKaylee.tsx). At 1440x900 and 390x844, in each place,
// every press inside the core (its body, its context band, its account band) must stand in front of no press outside it
// (sampled with elementFromPoint on a 5x5 grid over each overlap, the other press's box first cut by every ancestor that
// clips its overflow, and a point counted only where, with the core let through, it reaches that press) and must not run
// past the window. Where the core is
// layered at a desk (home, station) a point on the account band's outer rim, outside the body's press, must still reach
// the account band. The only presses made are the rail's Autopilot mark, its strip's Bugs and a phone's Menu; nothing is written.

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const SIZES = [
  { name: "1440x900", width: 1440, height: 900, desk: true },
  { name: "390x844", width: 390, height: 844, desk: false },
];
const HOME_PATH = "/home"; // src/shared/constants.ts, SESSIONS_HOME_PATH
const STATION_PATH = "/station"; // src/shared/constants.ts, STATION_PATH
// The rail's core stands on every page but the home, the station and Autopilot's At work (whose floor draws Kaylee itself): Autopilot,
// reached by its mark (walk/screens.toml's autopilot) and turned to Bugs by its strip, since the mark opens on At work at first.
const RAIL_MARK = '[data-places-rail-nav] [data-place="autopilot"]';
const BUGS_TAB = '[data-place-strip="autopilot"] [role="tab"]';
const PLACES = [
  { file: "PlacesRail.tsx", where: "the Places rail's core on Autopilot", path: null, core: "[data-places-rail-nav] [data-companion-core]", bandAtDesk: false },
  { file: "WorkspaceHome.tsx", where: "the home's core at " + HOME_PATH, path: HOME_PATH, core: "[data-workspace-home] [data-companion-core]", bandAtDesk: true },
  { file: "StationKaylee.tsx", where: "the station's core at " + STATION_PATH, path: STATION_PATH, core: "[data-companion-core]:has([data-station-kaylee-core])", bandAtDesk: true },
];
// The press a phone's head carries to bring out the Places drawer (PlacesRail's `drawer`).
const MENU = 'button[aria-label="Menu"]:visible';
const DRAWER = '[data-places-rail-nav][data-drawer="true"]';
const WAIT_MS = 30000;
const SETTLE_MS = 700; // the drawer's slide and the rail's fold are 200 ms (places.css)

/** Runs in the page: what the core's presses cover, where they run past the window, and whether its account band answers. */
function measure(coreSel) {
  const INTERACTIVE = 'button, a[href], [role="button"], [role="menuitem"], [role="tab"], [role="switch"], input, select, textarea';
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  };
  const name = (el) => (el.getAttribute("aria-label") || el.textContent || el.tagName).replace(/\s+/g, " ").trim().replace(/\S+@\S+/g, "<account>").slice(0, 70);
  // What of a press can be seen: its box cut by every ancestor that clips its overflow (a scroller hides what runs past it).
  const clipped = (el) => {
    const b = el.getBoundingClientRect();
    let left = b.left;
    let top = b.top;
    let right = b.right;
    let bottom = b.bottom;
    for (let p = el.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflowX === "visible" && s.overflowY === "visible") continue;
      const c = p.getBoundingClientRect();
      left = Math.max(left, c.left);
      top = Math.max(top, c.top);
      right = Math.min(right, c.right);
      bottom = Math.min(bottom, c.bottom);
    }
    return { left, top, right, bottom };
  };
  const core = [...document.querySelectorAll(coreSel)].find(shown);
  if (!core) return null;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const presses = [...core.querySelectorAll(INTERACTIVE)].filter(shown);
  const outside = [...document.querySelectorAll(INTERACTIVE)].filter((o) => shown(o) && !core.contains(o) && !o.contains(core));
  const covers = [];
  const spills = [];
  for (const p of presses) {
    const r = p.getBoundingClientRect();
    const past = { left: -r.left, right: r.right - W, top: -r.top, bottom: r.bottom - H };
    const over = Object.entries(past).filter(([, v]) => v > 0.5).map(([k, v]) => k + " edge by " + Math.round(v) + " px");
    if (over.length) spills.push('"' + name(p) + '" (' + Math.round(r.width) + "x" + Math.round(r.height) + ") runs past the window's " + over.join(", "));
    for (const o of outside) {
      const q = clipped(o);
      const x0 = Math.max(r.left, q.left, 0);
      const x1 = Math.min(r.right, q.right, W);
      const y0 = Math.max(r.top, q.top, 0);
      const y1 = Math.min(r.bottom, q.bottom, H);
      if (x1 - x0 <= 1 || y1 - y0 <= 1) continue;
      let hit = 0;
      for (let i = 0; i < 5; i++) {
        for (let j = 0; j < 5; j++) {
          const x = x0 + 0.5 + ((x1 - x0 - 1) * i) / 4;
          const y = y0 + 0.5 + ((y1 - y0 - 1) * j) / 4;
          const press = document.elementFromPoint(x, y)?.closest(INTERACTIVE);
          if (!press || !(press === p || p.contains(press))) continue;
          // Covered only if, with the core let through, the point reaches the other press: a press the page already hid
          // there (under a drawer, past a scroller) is not the core's doing.
          const lifted = [core, ...presses];
          const was = lifted.map((el) => el.style.pointerEvents);
          lifted.forEach((el) => { el.style.pointerEvents = "none"; });
          const under = document.elementFromPoint(x, y)?.closest(INTERACTIVE);
          lifted.forEach((el, k) => { el.style.pointerEvents = was[k]; });
          if (under && (under === o || o.contains(under))) hit++;
        }
      }
      if (hit) covers.push('"' + name(p) + '" stands in front of "' + name(o) + '" over ' + Math.round(x1 - x0) + "x" + Math.round(y1 - y0) + " px (" + hit + "/25 points)");
    }
  }
  const ring = core.querySelector("[data-account-ring]");
  let band = null;
  if (ring && shown(ring)) {
    const r = ring.getBoundingClientRect();
    const press = document.elementFromPoint(r.left + r.width / 2, r.top + 3)?.closest(INTERACTIVE);
    band = { side: Math.round(r.width), reaches: press === ring, hit: press ? name(press) : "nothing" };
  }
  return { covers, spills, band, size: Math.round(core.getBoundingClientRect().width) };
}

async function visible(locator) {
  try {
    await locator.first().waitFor({ state: "visible", timeout: WAIT_MS });
    return true;
  } catch (error) {
    if (error.name !== "TimeoutError") throw error;
    return false;
  }
}

runCase(async (t) => {
  const page = await withPage(t, { viewport: { width: SIZES[0].width, height: SIZES[0].height } });
  const fails = [];
  const seen = [];
  // Place by place, desk then phone: Autopilot has no address of its own (it is drawn over the root), so the phone's rail is
  // read on the same Autopilot page made 390 wide, where the rail is a drawer.
  for (const place of PLACES) {
    for (const size of SIZES) {
      await page.setViewportSize({ width: size.width, height: size.height });
      const label = place.file + " + CompanionCore.tsx — " + place.where + " at " + size.name;
      if (place.path !== null) {
        await page.goto(new URL(place.path, page.url()).href);
      } else if (size.desk) {
        await page.goto(new URL(HOME_PATH, page.url()).href);
        if (!(await visible(page.locator(RAIL_MARK)))) { fails.push(label + ": the rail drew no Autopilot mark"); continue; }
        await page.locator(RAIL_MARK).first().click();
        const bugs = page.locator(BUGS_TAB, { hasText: /^\s*Bugs\b/ }).first();
        if (!(await visible(bugs))) { fails.push(label + ": Autopilot's strip drew no Bugs tab"); continue; }
        if ((await bugs.getAttribute("aria-selected")) !== "true") await bugs.click();
      } else {
        if (!(await visible(page.locator(MENU)))) { fails.push(label + ": no Menu press to bring out the Places drawer"); continue; }
        await page.locator(MENU).first().click();
        if (!(await visible(page.locator(DRAWER)))) { fails.push(label + ": the Menu press brought out no Places drawer"); continue; }
      }
      if (!(await visible(page.locator(place.core)))) { fails.push(label + ": the core was never drawn in " + WAIT_MS / 1000 + " s"); continue; }
      await page.waitForTimeout(SETTLE_MS);
      const got = await page.evaluate(measure, place.core);
      if (got === null) { fails.push(label + ": the core was gone when measured"); continue; }
      const wrong = [...got.covers, ...got.spills];
      if (size.desk && place.bandAtDesk && !(got.band && got.band.reaches)) {
        wrong.push(got.band ? "a press on its account band's rim reaches " + JSON.stringify(got.band.hit) + ", not the band" : "it draws no account band to press");
      }
      if (wrong.length) fails.push(label + " (" + got.size + " px core): " + wrong.join("; "));
      else seen.push(place.file + " " + size.name + (got.band ? " band " + got.band.side + " px" : " no band"));
    }
  }
  if (fails.length) return broken(fails.join(" | "));
  return held("at 1440x900 and 390x844 Kaylee's core in the Places rail, at the home's foot and on the station covers no other press and stays in the window, and at a desk the home's and station's account bands answer a press: " + seen.join(", "));
});
