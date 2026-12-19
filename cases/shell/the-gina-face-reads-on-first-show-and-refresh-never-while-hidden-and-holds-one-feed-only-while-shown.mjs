// protects: src/modules/daybook-feedback/GinaView.tsx, src/modules/daybook-feedback/hooks/useNotesRead.ts, src/modules/cerberus/hooks/useKeptViews.ts, src/modules/cerberus/CerberusPanel.tsx, src/shared/api.ts
// writes: none
//
// The Gina face reads the lane only while shown: never shown, it asks nothing and holds no feed; shown, it reads the waiting
// notes at once and holds ONE EventSource on api.daybookFeedback.feedUrl(); Refresh reads again; hidden behind Fleet it
// closes the feed and the page makes no /api/daybook-feedback request at all; shown again it reads again and dials again.
// The lane's answers are this case's own (ids 7001, 7002), the feed is a stand-in the case drives. Nothing reaches the
// Daybook and nothing is written.

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { feedUrls, feedsLive, feedsMade, ginaTab, isGinaRequest, openCerberus, routeLane, row, stubFeed, until, waitingNote } from "../lib/gina_walk.mjs";

const DESKTOP = { width: 1440, height: 900 };
const QUIET_MS = 4000;
const SETTLE_MS = 500;

runCase(async (t) => {
  const page = await withPage(t, { viewport: DESKTOP });
  const lane = { notes: [waitingNote(7001, "Case note A. More words."), waitingNote(7002, "Case note B.", 90)], reads: [], posted: [], answer: null };
  const seen = [];
  page.on("request", (request) => { if (isGinaRequest(request.url())) seen.push({ at: Date.now(), path: new URL(request.url()).pathname }); });
  await routeLane(page, lane);
  await stubFeed(page);
  await openCerberus(page);
  await page.waitForTimeout(QUIET_MS);
  if (seen.length > 0 || lane.reads.length > 0 || (await feedsMade(page)) > 0) {
    return broken(`never shown, the Gina face already asked ${seen.length} request(s), read ${lane.reads.length} time(s) and made ${await feedsMade(page)} feed(s)`);
  }
  const tab = ginaTab(page);
  if ((await tab.count()) === 0) return broken("the Cerberus strip holds no Gina tab");
  await tab.click({ timeout: 30000 });
  if (!(await until(page, async () => lane.reads.length >= 1 && (await feedsLive(page)) === 1))) {
    return broken(`shown, the face made ${lane.reads.length} read(s) of the notes route and holds ${await feedsLive(page)} feed(s) in 30 s; it should read once and hold exactly one feed`);
  }
  if (lane.reads[0].state !== "waiting") return broken(`the first read asked state=${lane.reads[0].state}, not waiting`);
  const urls = await feedUrls(page);
  if (!/\/api\/daybook-feedback\/feed/.test(urls[0])) return broken(`the feed dialled ${urls[0]}, not the lane's /api/daybook-feedback/feed`);
  if (!(await until(page, async () => (await row(page, 7001).count()) === 1 && (await row(page, 7002).count()) === 1, 10000))) return broken("the two waiting notes the lane answered are not both drawn as rows");

  const afterShow = lane.reads.length;
  await page.locator("[data-gina-view]").getByRole("button", { name: "Refresh", exact: true }).first().click({ timeout: 30000 });
  if (!(await until(page, () => lane.reads.length > afterShow, 10000))) return broken("Refresh pressed, the face read nothing");

  await page.getByRole("tab", { name: "Fleet", exact: true }).click({ timeout: 30000 });
  const hiddenAt = Date.now();
  await page.waitForTimeout(SETTLE_MS);
  if ((await feedsLive(page)) !== 0) return broken(`hidden behind Fleet, ${await feedsLive(page)} feed(s) of the lane stay open`);
  const readsHidden = lane.reads.length;
  await page.waitForTimeout(QUIET_MS);
  const whileHidden = seen.filter((s) => s.at >= hiddenAt + SETTLE_MS);
  if (whileHidden.length > 0 || lane.reads.length !== readsHidden) return broken(`hidden, the face asked ${whileHidden.length} request(s) of /api/daybook-feedback in ${QUIET_MS / 1000} s: ${whileHidden.map((s) => s.path.split("/").pop()).join(", ")}`);

  const back = lane.reads.length;
  await tab.click({ timeout: 30000 });
  if (!(await until(page, async () => lane.reads.length > back && (await feedsLive(page)) === 1, 10000))) return broken(`shown again, reads ${back} → ${lane.reads.length}, live feeds ${await feedsLive(page)}; it should read again and hold one feed`);
  return held("never shown: nothing asked; shown: one read of state=waiting and one feed on /api/daybook-feedback/feed; Refresh read again; hidden: feed closed and nothing asked for 4 s; shown again: read again, one feed");
});