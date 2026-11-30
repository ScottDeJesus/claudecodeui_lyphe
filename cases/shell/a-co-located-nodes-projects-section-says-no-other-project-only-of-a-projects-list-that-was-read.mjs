// protects: src/modules/project-workspace/WorkspaceMain.tsx, src/modules/cerberus/CerberusPanel.tsx, src/modules/cerberus/fleet/NodeProjects.tsx
// writes: none
// "No other project to run here." is said only of a projects list that was read. CerberusPanel was mounted only after the
// workspace's first projects read (its prop's doc says so) until WorkspaceMain let the places draw before that read lands
// (card-b-153-c-1381). On the live dev app, signed in once, at 1440x900 and then 390x844: every GET /api/projects is held
// unanswered and the page reloaded, Cerberus is opened from the Menu, a co-located node of the live overview is pressed, and
// its Projects that run here section is read while the read is still held. It must not say "No other project to run here."
// when the workspace holds projects that run on no node. The held reads are let through after each size. Nothing is written.
import { api, withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const OVERVIEW = "/api/cerberus/overview";
const PROJECTS = "/api/projects";
const NO_CHOICES = "No other project to run here.";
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

async function atSize(t, page, viewport, node) {
  const at = viewport.width + "x" + viewport.height;
  await page.setViewportSize(viewport);
  let release = () => undefined;
  const opened = new Promise((resolve) => { release = resolve; });
  let asked = 0;
  const hold = async (route) => { asked += 1; await opened; await route.continue().catch(() => undefined); };
  await page.route(isProjects, hold);
  try {
    await page.reload({ waitUntil: "domcontentloaded" });
    const menu = page.getByRole("button", { name: "Menu", exact: true }).first();
    const place = page.locator("[data-place-name=\"cerberus\"]").first();
    await menu.or(place).first().waitFor({ state: "visible", timeout: 30000 }).catch(() => undefined);
    if (!(await shown(place)) && (await shown(menu))) await menu.click();
    await place.waitFor({ state: "visible", timeout: 8000 }).catch(() => undefined);
    if (!(await shown(place))) return { cannot: at + ": no Cerberus place to press at " + page.url() };
    if (asked === 0) return { cannot: at + ": the reload asked no GET " + PROJECTS + ", so holding it tested nothing" };
    await place.click();
    const strip = page.locator("[data-place-strip]").first();
    const face = strip.getByRole("tab", { name: "Cerberus", exact: true });
    if (await until(() => shown(face), 5000)) await face.click();
    // The fleet's ring draws no press per machine; its list view does, one row per machine. The view is put back after.
    const viewSwitch = page.locator("[data-hoop-view-switch]").first();
    if (!(await until(() => shown(viewSwitch), 15000))) return { cannot: at + ": with the read held, Cerberus drew no view switch (loader " + ((await shown(page.getByText(/Setting up your workspace/i).first())) ? "up" : "not up") + ")" };
    const wasRing = (await viewSwitch.getAttribute("data-hoop-view-switch")) === "hoop";
    if (wasRing) await viewSwitch.click();
    t.defer(async () => { if (wasRing) await page.locator("[data-hoop-view-switch=\"list\"]").first().click().catch(() => undefined); });
    const machine = page.locator("[data-hoop-row=\"" + node + "\"]").first();
    if (!(await until(() => shown(machine), 15000))) return { cannot: at + ": with the read held, Cerberus drew no press naming node " + node + " (loader " + ((await shown(page.getByText(/Setting up your workspace/i).first())) ? "up" : "not up") + ")" };
    await machine.click();
    const section = page.locator("[data-cerberus-node-opening] [data-cerberus-projects]").first();
    if (!(await until(() => shown(section), 8000))) return { cannot: at + ": node " + node + "'s opening drew no Projects that run here section" };
    await sleep(800);
    const said = (await section.innerText()).replace(/\s+/g, " ");
    if (said.includes(NO_CHOICES)) return { bad: at + ": with " + asked + " GET " + PROJECTS + " held unanswered, node " + node + "'s Projects that run here says \"" + NO_CHOICES + "\" of a list nobody has read — src/modules/project-workspace/WorkspaceMain.tsx mounts CerberusPanel with the unread empty projectChoices (src/modules/cerberus/CerberusPanel.tsx, src/modules/cerberus/fleet/NodeProjects.tsx)" };
    return { good: at + ": node " + node + "'s section read \"" + said.slice(0, 120) + "\" with the read held" };
  } finally {
    release();
    await page.unroute(isProjects, hold).catch(() => undefined);
  }
}

runCase(async (t) => {
  const ov = await api(OVERVIEW);
  const nodes = (ov.json && (ov.json.nodes || (ov.json.overview && ov.json.overview.nodes))) || [];
  const colocated = nodes.filter((n) => n.colocated);
  if (colocated.length === 0) return cannotRun("the live overview (" + OVERVIEW + " " + ov.status + ") holds no co-located node, so no Projects that run here menu is drawn");
  const pr = await api(PROJECTS);
  const list = Array.isArray(pr.json) ? pr.json : (pr.json && pr.json.projects) || [];
  const onANode = new Set(nodes.flatMap((n) => (n.projects || []).map((p) => p.projectId)));
  const free = list.filter((p) => p.projectId && !onANode.has(p.projectId));
  if (free.length === 0) return cannotRun("every project runs on a node, so No other project to run here would be true");
  const node = colocated[0].id;
  const page = await withPage(t, { viewport: SIZES[0] });
  const bad = [];
  const good = [];
  for (const viewport of SIZES) {
    const r = await atSize(t, page, viewport, node);
    if (r.cannot) return cannotRun(r.cannot);
    if (r.bad) bad.push(r.bad); else good.push(r.good);
  }
  if (bad.length) return broken(bad.join(" | ") + " — " + free.length + " projects run on no node");
  return held(good.join("; ") + " — " + free.length + " projects run on no node");
});
