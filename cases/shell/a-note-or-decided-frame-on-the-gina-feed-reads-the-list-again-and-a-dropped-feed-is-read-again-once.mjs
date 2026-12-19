// protects: src/modules/daybook-feedback/GinaView.tsx, src/modules/daybook-feedback/hooks/useNotesRead.ts, src/shared/api.ts
// writes: none
//
// While the Gina face is shown, a `note` frame on the lane's feed reads the list again (the new waiting note appears), a
// `decided` frame reads it again (the decided note leaves Waiting), and a feed that drops and comes back (the browser's own
// re-dial, error then open) is followed by a read of the list (a note sent during the drop appears) with at most one feed
// left open. The lane's answers and the feed are this case's own (ids 7003 to 7006). Nothing reaches the Daybook.

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { drop, emit, feedsLive, ginaTab, openCerberus, routeLane, row, stubFeed, until, waitingNote, decide } from "../lib/gina_walk.mjs";

runCase(async (t) => {
  const page = await withPage(t, { viewport: { width: 1440, height: 900 } });
  const lane = { notes: [waitingNote(7003, "Case note first.", 60)], reads: [], posted: [], answer: null };
  await routeLane(page, lane);
  await stubFeed(page);
  await openCerberus(page);
  if ((await ginaTab(page).count()) === 0) return broken("the Cerberus strip holds no Gina tab");
  await ginaTab(page).click({ timeout: 30000 });
  if (!(await until(page, async () => (await row(page, 7003).count()) === 1 && (await feedsLive(page)) === 1))) return broken(`shown, the face drew ${await row(page, 7003).count()} row(s) for its note and holds ${await feedsLive(page)} feed(s)`);

  lane.notes.unshift(waitingNote(7004, "Case note sent while she watches.", 1));
  if (!(await emit(page, "note", { id: "7004" }))) return broken("no open feed to send a note frame on");
  if (!(await until(page, async () => (await row(page, 7004).count()) === 1, 10000))) return broken("a note frame arrived on the feed and the new waiting note did not appear: the face did not read again");

  decide(lane.notes[0], "aside");
  await emit(page, "decided", { id: "7004", act: "aside" });
  if (!(await until(page, async () => (await row(page, 7004).count()) === 0, 10000))) return broken("a decided frame arrived and the decided note still stands under Waiting: the face did not read again");

  lane.notes.unshift(waitingNote(7005, "Case note sent while the feed was down.", 1));
  if (!(await drop(page))) return broken("no open feed to drop");
  if (!(await until(page, async () => (await row(page, 7005).count()) === 1, 15000))) return broken("the feed dropped and came back and the note sent meanwhile never appeared: the list was not read again");
  const live = await feedsLive(page);
  if (live !== 1) return broken(`after the drop and the re-dial ${live} feed(s) of the lane stand open, not one`);
  return held("a note frame, a decided frame and a dropped-and-back feed each read the list again; one feed stands open afterwards");
});