// protects: src/modules/arete/AreteRows.tsx, src/modules/arete/AreteSettingsSheet.tsx
// writes: none
// On a phone a cut title with no press to open it is a name he can never read: a touch screen never shows a title attribute.
// On the live dev app, at 390x844 and then at 1440x900: Autopilot > Housekeeping (the sweep ground's rows — GroundRow), then
// Autopilot > Optimizations (Her tickets — TicketRow; Suggested — SuggestionRow; What costs the most — ExpenseRow), then the
// station's settings sheet (its projects list, each project's name and path — AreteSettingsSheet.tsx). Each row's title is read
// for a cut form (a line clamp, an ellipsis) or a measured clip. A title in a row with no press (an expense, a card-less ticket,
// a sweep project, a settings project) must draw whole; a title inside the press that opens it may be cut only when it carries
// data-cut="intended". Every failing place is named with a count and one example. Nothing is written: the live reads are only drawn.
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { withPage } from "../lib/app.mjs";

const SIZES = [
  { name: "390x844", width: 390, height: 844 },
  { name: "1440x900", width: 1440, height: 900 },
];
const SHELL_LIMIT_MS = 30000;
const DRAW_LIMIT_MS = 30000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const shown = (locator) => locator.isVisible().catch(() => false);

const PLACES = {
  ground: { file: "AreteRows.tsx", row: "GroundRow", rows: "[data-arete-ground]", leaves: 1, needed: true },
  ticket: { file: "AreteRows.tsx", row: "TicketRow", rows: "[data-arete-ticket]", leaves: 1, needed: true },
  suggestion: { file: "AreteRows.tsx", row: "SuggestionRow", rows: "[data-arete-suggestion]", leaves: 1, needed: false },
  expense: { file: "AreteRows.tsx", row: "ExpenseRow", rows: "[data-arete-expense]", leaves: 1, needed: true },
  project: { file: "AreteSettingsSheet.tsx", row: "projects list", rows: "[data-arete-settings-sheet] [data-arete-project]", leaves: 2, needed: true },
};

async function until(check, ms) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) return null;
    await sleep(150);
  }
}

/** Pick one place of the rail: the Menu press brings the rail out where it is hidden (on a phone, as a drawer), a press picks the place, a second if the first did not arrive. */
async function pickPlace(page, id, arrived) {
  const menu = page.getByRole("button", { name: "Menu", exact: true }).first();
  const place = page.locator("[data-place-name=\"" + id + "\"]").first();
  await menu.or(place).first().waitFor({ state: "visible", timeout: SHELL_LIMIT_MS }).catch(() => undefined);
  if (!(await shown(place)) && (await shown(menu))) await menu.click();
  await place.waitFor({ state: "visible", timeout: 8000 }).catch(() => undefined);
  if (!(await shown(place))) return false;
  await place.click();
  if (await until(arrived, 5000)) return true;
  if (await shown(place)) await place.click();
  return Boolean(await until(arrived, 10000));
}

const counted = (page, selector) => until(async () => (await page.locator(selector).count()) > 0, DRAW_LIMIT_MS);

/** Each drawn row's first text leaves (its title; a project's name and path), each with its cut form, whether it sits in the row's own press, and whether it is marked as an intended cut. */
function read(page, place) {
  return page.locator(place.rows).evaluateAll((rows, take) => {
    const items = [];
    for (const row of rows) {
      if (row.getClientRects().length === 0) continue;
      const leaves = [...row.querySelectorAll("*")].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
      leaves.slice(0, take).forEach((el, part) => {
        const cs = getComputedStyle(el);
        const clamp = cs.getPropertyValue("-webkit-line-clamp") || "none";
        const ellipsis = cs.textOverflow === "ellipsis" && cs.overflowX !== "visible" && cs.whiteSpace.includes("nowrap");
        const block = cs.display !== "inline";
        const clipped = block && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
        const press = el.closest("button, a[href], [role=\"button\"]");
        items.push({
          text: (el.textContent || "").trim().slice(0, 48),
          part,
          form: clamp !== "none" && clamp !== "" ? "line-clamp-" + clamp : ellipsis ? "an ellipsis" : clipped ? "a clip" : null,
          press: Boolean(press && row.contains(press)),
          intended: Boolean(el.closest("[data-cut=\"intended\"]")),
        });
      });
    }
    return items;
  }, place.leaves);
}

function judge(key, size, items, fails, seen) {
  const place = PLACES[key];
  seen[key] = (seen[key] || 0) + items.length;
  for (const item of items) {
    if (key === "ticket" && !item.press) seen.bare = (seen.bare || 0) + 1;
    if (!item.form) continue;
    const label = place.file + " " + place.row + (key === "ticket" && !item.press ? " (no card)" : "") + (key === "project" ? (item.part ? " path" : " name") : "") + " at " + size.name;
    const why = item.press ? (item.intended ? null : "cut by " + item.form + " in its press with no data-cut=intended") : "cut by " + item.form + " in a row with no press";
    if (!why) continue;
    const at = label + ": " + why;
    const had = fails.get(at);
    if (had) had.count += 1;
    else fails.set(at, { at, count: 1, example: JSON.stringify(item.text) });
  }
}

async function walkSize(t, size, fails, seen) {
  const page = await withPage(t, { viewport: { width: size.width, height: size.height } });
  const auto = page.locator("[data-autopilot-strip]").first();
  if (!(await pickPlace(page, "autopilot", () => shown(auto)))) return "at " + size.name + " the rail's Autopilot place drew no strip — the way in moved, not a finding";

  await auto.getByRole("tab", { name: "Housekeeping", exact: true }).click();
  if (await counted(page, PLACES.ground.rows)) {
    await sleep(500);
    judge("ground", size, await read(page, PLACES.ground), fails, seen);
  }

  await auto.getByRole("tab", { name: "Optimizations", exact: true }).click();
  if (!(await counted(page, PLACES.ticket.rows))) return "at " + size.name + " Autopilot > Optimizations drew no ticket of hers — the way in moved or the list is empty, nothing to judge";
  await counted(page, PLACES.expense.rows);
  await sleep(800);
  for (const key of ["ticket", "suggestion", "expense"]) judge(key, size, await read(page, PLACES[key]), fails, seen);

  const gear = page.locator("[data-arete-settings]").first();
  if (!(await shown(gear))) return "at " + size.name + " the Optimizations face drew no settings press — the way in moved, not a finding";
  await gear.click();
  if (await counted(page, PLACES.project.rows)) {
    await sleep(500);
    judge("project", size, await read(page, PLACES.project), fails, seen);
  }
  return null;
}

runCase(async (t) => {
  const fails = new Map();
  const seen = {};
  for (const size of SIZES) {
    const lost = await walkSize(t, size, fails, seen);
    if (lost) return cannotRun(lost);
  }
  const missing = Object.keys(PLACES).filter((key) => PLACES[key].needed && !seen[key]);
  if (missing.length) return cannotRun("no row drew for " + missing.map((key) => PLACES[key].row).join(", ") + " — nothing to judge there");
  const tally = Object.keys(PLACES).map((key) => PLACES[key].row + " " + (seen[key] || 0)).join(", ") + ", card-less tickets " + (seen.bare || 0);
  if (fails.size) return broken("a title is cut with no way to read it whole on a touch screen: " + [...fails.values()].map((f) => f.at + " (" + f.count + "x, e.g. " + f.example + ")").join("; ") + " — titles read over both sizes: " + tally);
  return held("every title with no press draws whole and every cut title sits in its own press marked data-cut=intended, at 390x844 and 1440x900 — titles read: " + tally);
});
