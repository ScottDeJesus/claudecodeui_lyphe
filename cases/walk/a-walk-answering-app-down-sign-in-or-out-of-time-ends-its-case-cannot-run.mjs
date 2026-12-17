// protects: cases/lib/web_walk.mjs, cases/lib/files_phone_preview.mjs, cases/lib/files_names.mjs, cases/walk/web-walk-files-screen-is-reached-only-once-its-folder-listing-is-drawn.mjs, cases/walk/web-walk-opens-cloudcli-files-screen-at-phone-and-desktop.mjs, cases/walk/web-walk-opens-cloudcli-git-screen-at-phone-and-desktop.mjs, cases/walk/web-walk-git-screen-is-reached-only-once-the-git-state-is-read-never-on-its-reading-spinner.mjs, cases/walk/web-walk-file-preview-opens-the-registrys-default-sheet-past-column-cv-sample-at-phone-and-desktop.mjs, cases/walk/a-walk-that-opens-settings-then-another-place-reaches-it-at-phone-and-desktop.mjs, cases/walk/restorly-walk-job-section-entries-open-with-their-own-section-selected.mjs, cases/walk/restorly-walk-schedule-variant-entries-draw-something-the-plain-schedule-does-not.mjs
// writes: none
//
// How a browser case reads a web-walk answer that is a fault (card c-2812). Every walk case and the two Files-preview libs are run, each
// in a scratch copy, against a stubbed web-walk that answers a fault object and no failed step: app-down, sign-in, and a walk that
// passed its timeout_ms. None of those measured the promise, so each case must end CANNOT RUN, never BROKEN. The app is never opened.
import { broken, held, runCase } from "../lib/case.mjs";
import { ids, readPlaces } from "../lib/walk_verdict_rig.mjs";

const MODES = ["app-down", "sign-in", "late"];

runCase(async () => {
  const got = await readPlaces(MODES);
  const parts = [];
  for (const mode of MODES) {
    const bad = got.filter((r) => r.mode === mode && r.word !== "CANNOT RUN");
    if (bad.length) parts.push(mode + " not CANNOT RUN in " + bad.length + ": " + ids(bad));
  }
  if (parts.length) return broken(parts.join("; "));
  return held("app-down, sign-in and an out-of-time walk each end all " + got.length / MODES.length + " places CANNOT RUN");
});
