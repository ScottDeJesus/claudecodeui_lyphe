// From outside the Bugs view, one address opens one ticket in the board itself: the app's address carrying the ticket landing
// param, ?ticket=<boardId>/<cardId>, brings the Bugs place forward with that card's drawer open, and the param is taken off
// the address in the same landing (the rule RUNNER_LANDING_PARAM and ROADMAP_LANDING_PARAM follow in src/shared/constants.ts).
// Before this door the board's open card was useKanbanLanes' local state, and nothing outside the board could set it.
//
// The board is lib/kanban_board.mjs's made-up board, every /api/kanban* answer the lib's: nothing reaches the server. The page
// is first left on the sessions home, then sent to /home?ticket=<board>/<card>. Read at 1280x800. Nothing is written.
//
// protects: src/shared/constants.ts, src/modules/project-workspace/hooks/useRunnerLanding.ts, src/modules/kanban/KanbanPanel.tsx, src/modules/kanban/hooks/useKanbanLanes.ts
// writes: none

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { BOARD, CARDS, openBoard, openingOf } from "../lib/kanban_board.mjs";

// Desktop: the places rail stands there, and the lib reaches the board through its button.
const DESKTOP = { width: 1280, height: 800 };
const WAIT_MS = 15000;
const PARAM = "ticket";
const CARD = CARDS.bug;

runCase(async (t) => {
  const page = await withPage(t, { viewport: DESKTOP });
  // The lib's board answers every board read from here on, across the navigation below.
  await openBoard(page);
  if (await openingOf(page, CARD.id).isVisible()) return broken("the card's drawer was already open before any landing");

  const origin = new URL(page.url()).origin;
  const landing = origin + "/home?" + new URLSearchParams({ [PARAM]: BOARD.id + "/" + CARD.id });
  await page.goto(landing, { waitUntil: "domcontentloaded" });

  const panel = page.locator("[data-kanban-panel]").first();
  const panelUp = await panel.waitFor({ timeout: WAIT_MS }).then(() => true, () => false);
  const opened = await openingOf(page, CARD.id).waitFor({ timeout: WAIT_MS }).then(() => true, () => false);
  const left = new URL(page.url());
  const failures = [];
  if (!panelUp) failures.push("the Bugs place did not come forward ([data-kanban-panel] not shown) at " + left.pathname);
  if (!opened) failures.push('no drawer opened on "' + CARD.title + '" ([data-bug-opening="' + CARD.id + '"] not shown)');
  if (left.searchParams.has(PARAM)) failures.push("the address still carries ?" + PARAM + "=" + left.searchParams.get(PARAM));
  if (failures.length > 0) return broken(failures.join("; "));
  return held('?' + PARAM + '=' + BOARD.id + '/' + CARD.id + ' opened the Bugs place with "' + CARD.title + '" in its drawer and left ' + left.pathname + left.search);
});
