// bug_title_rig.mjs — the open bug card on the made-up board (lib/kanban_board.mjs), its detail answered here with a long title.
//   SIZES        the two sizes a card of the open bug's Opening is read at
//   LONG_TITLE   a title longer than the Opening is wide at both sizes, with an unbroken path in it
//   openLong(t, size, edit?) -> {page, opening, id, writes}   the board opened, the card's Opening hung from its slot;
//                writes collects every non-GET request to this card ({method, body}); edit(detail) may change the detail answered
// Nothing reaches the server: a board write is answered {} by lib/kanban_board.mjs.
import { withPage } from "./app.mjs";
import { CARDS, detailOf, openBoard, openDrawer } from "./kanban_board.mjs";

export const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];
export const LONG_TITLE = "Late contact and on-site visits for NAPA jobs are logged late when the technician arrives at /api/restorly/appointments/very-long-route-name-without-any-space-in-it/slots today";

export async function openLong(t, size, edit = (d) => d) {
  const card = CARDS.regress;
  const detail = edit({ ...detailOf(card), title: LONG_TITLE });
  const page = await withPage(t, { viewport: size.viewport });
  await openBoard(page);
  await page.route(new RegExp("/api/kanban/cards/" + card.id + "(\\?|$)"), (route) =>
    route.request().method() === "GET"
      ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ card: detail }) })
      : route.fallback());
  const writes = [];
  page.on("request", (r) => { if (r.method() !== "GET" && r.url().includes("/api/kanban/cards/" + card.id)) writes.push({ method: r.method(), body: r.postData() }); });
  const opening = await openDrawer(page, card.id);
  await opening.locator("[data-bug-title]").first().waitFor({ timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(800);
  return { page, opening, id: card.id, writes, title: detail.title };
}
