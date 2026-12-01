// CloudCLI open at a desk -> Autopilot's mark is pressed, then the strip's Test Suite tab, then the tray's Cases, then Bugs and Test Suite again -> the strip names Test Suite directly after Bugs, the Test Suite pane draws its reading under it, and the tray's chosen option is Broken on both openings.
//
// protects: src/shared/constants.ts, src/shared/types.ts, src/modules/project-workspace/context/PlacesContext.tsx, src/modules/project-workspace/WorkspaceMain.tsx, src/modules/project-workspace/hooks/useProjectsState.ts, src/modules/test-suite/index.ts, src/modules/test-suite/lazyTestSuiteTab.ts, src/modules/test-suite/TestSuiteTab.tsx
// writes: none

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { emptyPage, firstLine, leaveForBugs, liveSummary, openSuiteHost, strip, word, WAIT_MS } from "../lib/test_suite_face.mjs";

// A probe's fault goes here (lib/test_suite_face.mjs, rewrites); the case itself passes none.
const OPTIONS = {};

runCase(async (t) => {
  const base = await liveSummary();
  const host = await openSuiteHost(t, Object.assign({}, OPTIONS, { summary: (n) => Object.assign({}, base, { at: base.at + n }), cases: emptyPage }));
  const page = host.page;
  await page.locator('[data-place="autopilot"]').first().click({ timeout: WAIT_MS });
  const tabs = strip(page).getByRole("tab");
  const stripDrawn = await tabs.first().waitFor({ timeout: WAIT_MS }).then(() => true, () => false);
  if (!stripDrawn) return broken("pressing Autopilot's mark drew no strip named Autopilot");
  await page.waitForTimeout(1000);
  const names = (await tabs.allInnerTexts()).map((n) => n.replace(/\s+/g, " ").trim());
  const bugs = names.findIndex((n) => /^Bugs\b/.test(n));
  const suite = names.findIndex((n) => n.startsWith("Test Suite"));
  if (suite === -1) return broken("Autopilot's strip names " + JSON.stringify(names) + " and no Test Suite");
  if (bugs === -1 || suite !== bugs + 1) return broken("Autopilot's strip names " + JSON.stringify(names) + ": Test Suite is not directly after Bugs");
  const tray = () => page.getByRole("radiogroup", { name: word("testSuite.views.label") });
  const chosen = async () => {
    const drawn = await tray().waitFor({ timeout: WAIT_MS }).then(() => true, () => false);
    if (!drawn) return "(no tray)";
    return (await tray().locator('[role="radio"][aria-checked="true"]').allInnerTexts()).map((s) => s.trim()).join("|") || "(none chosen)";
  };
  const pane = async () => page.locator('[data-test-suite="read"]').first().waitFor({ timeout: WAIT_MS }).then(() => null, (e) => firstLine(e));
  await tabs.nth(suite).click();
  const first = await pane();
  if (first) return broken("pressing Test Suite drew no reading in its pane: " + first);
  const opening = await chosen();
  if (opening !== word("testSuite.views.broken")) return broken("the face opened with the tray on " + opening + ", not " + word("testSuite.views.broken"));
  await tray().getByRole("radio", { name: word("testSuite.views.cases") }).click({ timeout: WAIT_MS });
  const moved = await chosen();
  if (moved !== word("testSuite.views.cases")) return broken("pressing Cases left the tray on " + moved);
  await leaveForBugs(page);
  await strip(page).getByRole("tab", { name: "Test Suite" }).click({ timeout: WAIT_MS });
  const second = await pane();
  if (second) return broken("the second press of Test Suite drew no reading: " + second);
  const reopening = await chosen();
  if (reopening !== word("testSuite.views.broken")) return broken("left on Cases and opened again, the tray stands on " + reopening + ", not " + word("testSuite.views.broken"));
  return held("the strip reads " + JSON.stringify(names) + "; Test Suite drew its pane and its tray stood on Broken at both openings, Cases between them");
});
