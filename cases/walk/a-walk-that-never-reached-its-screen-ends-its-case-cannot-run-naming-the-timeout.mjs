// protects: cases/lib/web_walk.mjs, cases/lib/files_phone_preview.mjs, cases/lib/files_names.mjs, cases/walk/web-walk-files-screen-is-reached-only-once-its-folder-listing-is-drawn.mjs, cases/walk/web-walk-opens-cloudcli-files-screen-at-phone-and-desktop.mjs, cases/walk/web-walk-opens-cloudcli-git-screen-at-phone-and-desktop.mjs, cases/walk/web-walk-git-screen-is-reached-only-once-the-git-state-is-read-never-on-its-reading-spinner.mjs, cases/walk/web-walk-file-preview-opens-the-registrys-default-sheet-past-column-cv-sample-at-phone-and-desktop.mjs, cases/walk/a-walk-that-opens-settings-then-another-place-reaches-it-at-phone-and-desktop.mjs, cases/walk/restorly-walk-job-section-entries-open-with-their-own-section-selected.mjs, cases/walk/restorly-walk-schedule-variant-entries-draw-something-the-plain-schedule-does-not.mjs
// writes: none
//
// How a browser case reads a web-walk answer whose screen was never reached (card c-2812). Every walk case (cloudcli files, git,
// file-preview, settings, the two restorly ones) and the two Files-preview libs are run, each in a scratch copy, against a stubbed
// web-walk that answers one fixed failed step. A step of kind screen that timed out (`locator.waitFor: Timeout 45000ms exceeded`)
// measured nothing, so the case must end CANNOT RUN with that Timeout line in its saw (the runner reruns such a case at half width);
// a step that really failed (a see that found the wrong thing) must still end BROKEN with its words. The app is never opened.
import { broken, held, runCase } from "../lib/case.mjs";
import { MARK, TIMEOUT, ids, readPlaces } from "../lib/walk_verdict_rig.mjs";

runCase(async () => {
  const got = await readPlaces(["reach", "real"]);
  const badReach = got.filter((r) => r.mode === "reach" && !(r.word === "CANNOT RUN" && TIMEOUT.test(r.saw)));
  const badReal = got.filter((r) => r.mode === "real" && !(r.word === "BROKEN" && r.saw.includes(MARK)));
  if (badReach.length || badReal.length) {
    const parts = [];
    if (badReach.length) parts.push("screen never reached, not CANNOT RUN with the Timeout line in " + badReach.length + " of " + got.filter((r) => r.mode === "reach").length + ": " + ids(badReach));
    if (badReal.length) parts.push("a really failed step not BROKEN in: " + ids(badReal));
    return broken(parts.join("; "));
  }
  return held("a never-reached screen ends every one of " + got.length / 2 + " places CANNOT RUN with the Timeout line, and a really failed step ends each BROKEN");
});
