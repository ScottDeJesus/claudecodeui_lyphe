// protects: src/shared/ui/verve/feedback.css, src/modules/file-manager/PreviewHeader.tsx, src/modules/rnd/RndFoot.tsx, src/modules/roadmap/RoadmapTab.tsx, src/modules/cerberus/CerberusFoot.tsx, src/modules/kanban/BugFoot.tsx, src/shared/context/PlaceStripContext.tsx, src/modules/git-panel/GitPanel.tsx, src/modules/inbox/InboxPanel.tsx, src/shared/ui/Tabs.tsx
// writes: none
//
// A SEGMENTED TAB STANDS 44 PX UNDER A FINGER BY THE KIT'S OWN RULE, AND A DESK KEEPS ITS STRIP (card c-2804). .vv-tabs__tab in
// feedback.css was padding 8px 18px and nothing else: a word tab drew 38 px tall and a tab folded to its mark (below lg) 51x31, so every
// screen patched its own row (finger:[&_[role=tab]]:min-h-11, or max-md: in the Files preview header) and a screen without a patch (Git,
// Inbox) stayed under 44. The underline register and .vv-segmented__option already carry the floor. The app's real stylesheet (verve
// sheets, tokens.css, src/index.css, through Vite) is drawn on a fresh page of the checks browser at 1440x900 (a mouse) and 390x844
// (isMobile and hasTouch, so the pointer is coarse and the width narrow). Nine places are drawn, each with the real Tabs markup (two word
// tabs and two mark tabs whose word folds away below lg): the kit's bare strip, and each consumer inside the className string its file
// wraps the strip in (the quoted string on the line that names [role=tab]), with every per-strip min-h-11 / min-w-11 token on a tab
// REMOVED, so what stands is the kit's rule and what the consumer still adds (px-2, text-[12.5px], p-0.5, gap-0, ...). Git and Inbox
// wrap their strip in nothing that touches a tab, so they are drawn bare (Inbox with the equal share it passes on a phone). Held when at
// 390x844 every tab of every place is at least 43.5x43.5 and at 1440x900 no word tab is taller than 40.5. A BROKEN line names each place
// that fails. No model call, nothing written outside the case's scratch.

import fs from "node:fs";
import path from "node:path";
import { runCase, held, broken, CannotRun } from "../lib/case.mjs";
import { appStylesheet, REPO } from "../lib/stylesheet_build.mjs";

const FLOOR = 43.5; // 44 px, less the half pixel a layout may round away
const DESK_CEILING = 40.5; // the drawn strip is 38 px; a desk never grows to 44
const PLACES = [
  { file: "src/shared/ui/verve/feedback.css", bare: true },
  { file: "src/modules/file-manager/PreviewHeader.tsx" },
  { file: "src/modules/rnd/RndFoot.tsx" },
  { file: "src/modules/roadmap/RoadmapTab.tsx" },
  { file: "src/modules/cerberus/CerberusFoot.tsx" },
  { file: "src/modules/kanban/BugFoot.tsx" },
  { file: "src/shared/context/PlaceStripContext.tsx" },
  { file: "src/modules/git-panel/GitPanel.tsx", bare: true },
  { file: "src/modules/inbox/InboxPanel.tsx", bare: true, equal: true },
];
const SIZES = [
  { name: "1440x900", width: 1440, height: 900, phone: false },
  { name: "390x844", width: 390, height: 844, phone: true },
];
const PATCH = /\[role=tab\]\]:min-[hw]-11$/;
const attr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/** The class tokens of the className string on the file's line that names [role=tab], less each min-h-11 / min-w-11 aimed at a tab; "" when the file has no such line. */
function wrapperOf(rel) {
  const full = path.join(REPO, rel);
  if (!fs.existsSync(full)) throw new CannotRun(rel + " is not in the tree");
  for (const line of fs.readFileSync(full, "utf8").split("\n")) {
    if (!line.includes("[role=tab")) continue;
    const m = line.match(/className=(?:"([^"]*)"|\{?`([^`]*)`)/);
    if (!m) continue;
    return (m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, " ").split(/\s+/).filter((tok) => tok && !PATCH.test(tok)).join(" ");
  }
  return "";
}

const MARK = '<svg class="vv-tabs__icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="currentColor"/></svg>';
function strip(place) {
  const tab = (inner, on) => `<button type="button" role="tab" class="vv-tabs__tab" aria-selected="${on}">${inner}</button>`;
  const word = (w, on) => tab(w, on);
  const mark = (w, on) => tab(`${MARK}<span class="max-lg:hidden">${w}</span>`, on);
  const tabs = place.equal
    ? [word("Needs you", true), word("Waiting", false), word("Done", false)]
    : [word("Changes", true), word("History", false), mark("Preview", false), mark("Raw", false)];
  return `<div role="tablist" class="vv-tabs inline-flex items-center${place.equal ? " vv-tabs--equal" : ""}">${tabs.join("")}</div>`;
}

const READ = () => [...document.querySelectorAll("[data-fx]")].map((box) => ({
  i: Number(box.getAttribute("data-fx")),
  tabs: [...box.querySelectorAll('[role="tab"]')].map((tab) => {
    const r = tab.getBoundingClientRect();
    const mark = !!tab.querySelector(".vv-tabs__icon") && getComputedStyle(tab.querySelector("span")).display === "none";
    return { mark, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
  }),
}));

runCase(async (t) => {
  const css = await appStylesheet(t);
  const list = PLACES.map((place) => ({ ...place, wrapper: place.bare ? "" : wrapperOf(place.file) }));
  const body = list.map((p, i) => `<div data-fx="${i}" style="padding:6px 8px"><div class="${attr(p.wrapper)}">${strip(p)}</div></div>`).join("");
  const page0 = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body>${body}</body></html>`;
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  t.defer(() => browser.close());
  const wrong = new Map(); // place -> what is wrong there (the verdict line is cut at 400 characters: paths lead, detail follows)
  for (const size of SIZES) {
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, isMobile: size.phone, hasTouch: size.phone });
    try {
      const page = await context.newPage();
      await page.setContent(page0, { waitUntil: "load" });
      const coarse = await page.evaluate(() => matchMedia("(pointer: coarse)").matches && matchMedia("(hover: none)").matches);
      if (coarse !== size.phone) throw new CannotRun(size.name + ": the emulated pointer is " + (coarse ? "coarse" : "fine") + ", not what the size asks for");
      for (const row of await page.evaluate(READ)) {
        const p = list[row.i];
        if (!row.tabs.length || row.tabs.some((x) => x.w < 4 || x.h < 4)) throw new CannotRun(size.name + ": " + p.file + " drew a strip with no tab box");
        const note = (s) => wrong.set(p.file, [...(wrong.get(p.file) || []), size.name + " " + s]);
        if (size.phone) {
          const small = row.tabs.filter((x) => x.w < FLOOR || x.h < FLOOR);
          if (small.length) note(small.map((x) => (x.mark ? "mark " : "word ") + x.w + "x" + x.h).join(", ") + " under 44x44");
        } else {
          const tall = row.tabs.filter((x) => !x.mark && x.h > DESK_CEILING);
          if (tall.length) note("a word tab " + tall[0].h + " tall, the desk strip grew");
        }
      }
    } finally {
      await context.close();
    }
  }
  if (wrong.size) return broken("a segmented tab is off at " + [...wrong.keys()].join(", ") + " — " + [...wrong].map(([k, v]) => k.split("/").pop() + ": " + v.join("; ")).join(" | "));
  return held("every word and mark-only tab of the kit's strip and of " + (PLACES.length - 1) + " consumer strips is at least 44x44 at 390x844 with a finger, with no per-strip min-h-11, and no word tab grows past 40 px at 1440x900");
});