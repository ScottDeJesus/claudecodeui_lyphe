// EVERY LINE-CLAMP IN THE CHAT APP IS MARKED data-cut="intended" OR SHOWS ITS TEXT WHOLE (card c-2815): a clamp with no mark makes the web walk's cutoff check count the cut as a mistake wherever its text is long.
//
// protects: src/modules/affected-areas/FacePhoto.tsx, src/modules/affected-areas/MarkPresses.tsx, src/modules/analytics/sections/web-walk/WebWalkAutocorrection.tsx, src/modules/chat/tools/SubagentPanel.tsx, src/modules/companion/CompanionActionCard.tsx, src/modules/companion/CompanionStatus.tsx, src/modules/companion/CompanionTalkButton.tsx, src/modules/dispatcher/LaneCardHead.tsx, src/modules/dispatcher/WaitingAsks.tsx, src/modules/heal/HealItemRow.tsx, src/modules/heal/HealRuleList.tsx, src/modules/memory-intake/LessonReviewList.tsx, src/modules/rnd/CandidateRow.tsx, src/modules/roadmap/CelebrationLayer.tsx, src/modules/roadmap/modals/BlockDialog.tsx, src/modules/roadmap/modals/FeatureDialog.tsx, src/modules/roadmap/panel/PanelRows.tsx, src/modules/roadmap/stack/StackCard.tsx, src/modules/station/StationKaylee.tsx, src/modules/task-master/NextTaskBanner.tsx, src/modules/task-master/TaskCard.tsx, src/modules/task-master/modals/TaskDetailModal.tsx, src/modules/upload-runs/LiveNow.tsx
// writes: none
//
// For every `line-clamp-N` in the 23 files the diagnosis names, the case takes the class string the clamp sits in, draws a paragraph with those very classes holding a long text on the app's
// real stylesheet (lib/stylesheet_build.mjs) on a fresh page of the checks browser, at 1440x900 and 390x844, no network, nothing written. The paragraph carries data-cut="intended" when the source
// has it within three lines of the clamp (the card's own measure). Judged by what the page measures: a text the clamp cuts counts as cut unless it or an ancestor carries data-cut="intended"
// (the cutoff check's rule; a title does not make it meant). A clamp the cure drops, or a site that shows its text whole, passes. The line numbers it names are the source's today.

import fs from "node:fs";
import path from "node:path";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { REPO, SIZES, openPage, sizeName } from "../lib/task_list_content.mjs";
import { appStylesheet } from "../lib/stylesheet_build.mjs";

const FILES = ["src/modules/affected-areas/FacePhoto.tsx","src/modules/affected-areas/MarkPresses.tsx","src/modules/analytics/sections/web-walk/WebWalkAutocorrection.tsx","src/modules/chat/tools/SubagentPanel.tsx","src/modules/companion/CompanionActionCard.tsx","src/modules/companion/CompanionStatus.tsx","src/modules/companion/CompanionTalkButton.tsx","src/modules/dispatcher/LaneCardHead.tsx","src/modules/dispatcher/WaitingAsks.tsx","src/modules/heal/HealItemRow.tsx","src/modules/heal/HealRuleList.tsx","src/modules/memory-intake/LessonReviewList.tsx","src/modules/rnd/CandidateRow.tsx","src/modules/roadmap/CelebrationLayer.tsx","src/modules/roadmap/modals/BlockDialog.tsx","src/modules/roadmap/modals/FeatureDialog.tsx","src/modules/roadmap/panel/PanelRows.tsx","src/modules/roadmap/stack/StackCard.tsx","src/modules/station/StationKaylee.tsx","src/modules/task-master/NextTaskBanner.tsx","src/modules/task-master/TaskCard.tsx","src/modules/task-master/modals/TaskDetailModal.tsx","src/modules/upload-runs/LiveNow.tsx"];
const ORIGIN = "http://clamp-marks.case";
const TEXT = "Quillon " + "the quick brown fox jumps over the lazy dog and keeps on running past any width a row has. ".repeat(14);

/** Every line-clamp in the files: {rel, line, classes, marked}. A missing file is returned as {rel, gone}. */
function sites() {
  const out = [];
  for (const rel of FILES) {
    let src;
    try { src = fs.readFileSync(path.join(REPO, rel), "utf8"); } catch { out.push({ rel, gone: true }); continue; }
    const lines = src.split("\n");
    lines.forEach((line, i) => {
      for (const m of line.matchAll(/line-clamp-\d/g)) {
        let a = m.index, b = m.index + m[0].length;
        while (a > 0 && !/["'`]/.test(line[a - 1])) a -= 1;
        while (b < line.length && !/["'`]/.test(line[b])) b += 1;
        const classes = line.slice(a, b).replace(/\$\{[^}]*\}/g, " ").split(/\s+/).filter((c) => c && !/[{}()?"'`]/.test(c));
        const near = lines.slice(Math.max(0, i - 3), i + 4).join("\n");
        out.push({ rel, line: i + 1, classes: classes.join(" "), marked: /data-cut[^\n]{0,20}intended/.test(near) });
      }
    });
  }
  return out;
}

const html = (list, width) =>
  "<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><link rel='stylesheet' href='/app.css'></head><body class='bg-background text-foreground'>" +
  "<div style='width:" + width + "px'><p id='control' class='line-clamp-2'>" + TEXT + "</p>" +
  list.map((s, i) => "<div data-i='" + i + "'><p " + (s.marked ? "data-cut='intended' " : "") + "class='" + s.classes.replace(/'/g, "") + "'>" + TEXT + "</p></div>").join("") +
  "</div></body></html>";

const READ = () => {
  const cut = (p) => /^(hidden|clip)$/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 1;
  return {
    control: cut(document.getElementById("control")),
    sites: [...document.querySelectorAll("[data-i] > p")].map((p) => ({ i: Number(p.parentElement.dataset.i), cut: cut(p), marked: !!p.closest('[data-cut="intended"]') })),
  };
};

runCase(async (t) => {
  const list = sites();
  const gone = list.filter((s) => s.gone);
  if (gone.length) return cannotRun("the file is not where the diagnosis named it: " + gone.map((s) => s.rel).join(", ") + " — the case's list needs the new path");
  const css = await appStylesheet(t);
  const page = await openPage(t);
  let body = "";
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) return route.abort();
    if (url.pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: css });
    return route.fulfill({ contentType: "text/html", body });
  });
  const found = new Map();
  for (const size of SIZES) {
    body = html(list, Math.min(size.width - 32, 360));
    await page.setViewportSize(size);
    await page.goto(ORIGIN + "/");
    await page.waitForTimeout(300);
    const r = await page.evaluate(READ);
    if (!r.control) return cannotRun("a plain line-clamp-2 paragraph was not cut at " + sizeName(size) + " — the stylesheet or the rig, never a finding");
    for (const s of r.sites) {
      if (!s.cut || s.marked) continue;
      const site = list[s.i];
      const key = site.rel + ":" + site.line + " (" + site.classes.split(" ").filter((c) => /line-clamp/.test(c)).join(" ") + ")";
      found.set(key, [...(found.get(key) || []), sizeName(size)]);
    }
  }
  if (found.size) return broken(found.size + " clamp(s) cut a long text with no data-cut=intended: " + [...found].map(([k, at]) => k + " at " + at.join(", ")).join("; "));
  return held(list.length + " line-clamp site(s) in the 23 files each carried data-cut=\"intended\" or cut nothing, at 1440 and 390 wide");
});