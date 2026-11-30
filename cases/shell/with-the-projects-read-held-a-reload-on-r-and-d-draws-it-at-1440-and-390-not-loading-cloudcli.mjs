// protects: src/modules/project-workspace/WorkspaceMain.tsx, src/modules/project-workspace/WorkspaceStateView.tsx
// writes: none
// A place that reads no project draws while the startup projects read is still out. On the live dev app, signed in once,
// at 1440x900 and then at 390x844: every GET /api/projects the page makes is held unanswered and the page is loaded again
// (it lands on the sessions home, /home); then the Menu's Autopilot place is pressed and its strip turned to R&D, the steps
// of the 2026-11-29 walks. Within 12 s of the press R&D's Scout now must be drawn and the shell's Loading CloudCLI / Setting
// up your workspace loader must not be, while the held read is still unanswered. WorkspaceMain.tsx's whole-pane gate on the
// projects read is what kept R&D off the screen. One page walks both sizes (a second withPage in one process missed its
// identity answer, measured 2026-11-30). The held reads are let through after each size. Nothing is written.
import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const SHELL_LIMIT_MS = 30000;
const DRAW_LIMIT_MS = 12000;
const PROJECTS = "/api/projects";
const LOADER = /Loading CloudCLI|Setting up your workspace/i;
const shown = (locator) => locator.isVisible().catch(() => false);
const isProjects = (url) => url.pathname === PROJECTS;

async function until(check, ms) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) return null;
    await sleep(100);
  }
}

async function atSize(page, viewport) {
  const at = viewport.width + "x" + viewport.height;
  await page.setViewportSize(viewport);
  let release = () => undefined;
  const opened = new Promise((resolve) => { release = resolve; });
  let asked = 0;
  const hold = async (route) => {
    asked += 1;
    await opened;
    await route.continue().catch(() => undefined);
  };
  await page.route(isProjects, hold);
  try {
    await page.reload({ waitUntil: "domcontentloaded" });
    const menu = page.getByRole("button", { name: "Menu", exact: true }).first();
    const place = page.locator("[data-place-name=\"autopilot\"]").first();
    const loader = page.getByText(LOADER).first();
    const strip = page.locator("[data-autopilot-strip]").first();
    const scout = page.getByRole("button", { name: /Scout now/i }).first();
    await menu.or(place).first().waitFor({ state: "visible", timeout: SHELL_LIMIT_MS }).catch(() => undefined);
    if (!(await shown(place)) && (await shown(menu))) await menu.click();
    await place.waitFor({ state: "visible", timeout: 8000 }).catch(() => undefined);
    if (!(await shown(place))) return { cannot: at + ": with the projects read held, the reloaded page offered no Autopilot place to press (Menu " + ((await shown(menu)) ? "shown" : "not shown") + ") at " + page.url() };
    if (asked === 0) return { cannot: at + ": the reload asked no GET " + PROJECTS + ", so holding it tested nothing" };
    const pressed = Date.now();
    await place.click();
    if (!(await until(() => shown(strip), DRAW_LIMIT_MS))) {
      const seen = (await shown(loader)) ? "the main pane drew Loading CloudCLI / Setting up your workspace" : "no Autopilot strip was drawn";
      return { bad: at + ": Autopilot pressed with " + asked + " GET " + PROJECTS + " held unanswered, and for " + Math.round(DRAW_LIMIT_MS / 1000) + " s " + seen + " — src/modules/project-workspace/WorkspaceMain.tsx gates the pane on the projects read" };
    }
    await strip.getByRole("tab", { name: "R&D", exact: true }).click();
    const drew = await until(() => shown(scout), Math.max(1000, DRAW_LIMIT_MS - (Date.now() - pressed)));
    const took = Date.now() - pressed;
    const loaderAfter = await shown(loader);
    if (drew && !loaderAfter) return { good: at + " drew R&D's Scout now " + took + " ms after the Autopilot press with " + asked + " GET " + PROJECTS + " held" };
    return { bad: at + ": R&D picked with " + asked + " GET " + PROJECTS + " held unanswered, and " + (loaderAfter ? "the main pane drew Loading CloudCLI / Setting up your workspace" : "no Scout now was drawn") + " — src/modules/project-workspace/WorkspaceMain.tsx gates the pane on the projects read" };
  } finally {
    release();
    await page.unroute(isProjects, hold).catch(() => undefined);
  }
}

runCase(async (t) => {
  const page = await withPage(t, { viewport: SIZES[0] });
  const bad = [];
  const good = [];
  for (const viewport of SIZES) {
    const r = await atSize(page, viewport);
    if (r.cannot) return cannotRun(r.cannot);
    if (r.bad) bad.push(r.bad); else good.push(r.good);
  }
  if (bad.length) return broken(bad.join(" | "));
  return held(good.join("; "));
});
