// protects: src/index.css, src/modules/project-creation-wizard/FolderBrowserModal.tsx, src/shared/ui/buttonVariants.ts, src/modules/upload-runs/UploadsPills.tsx, src/modules/scheduling-report/SchedulingPills.tsx, src/modules/sidebar/SidebarNewChatButton.tsx
// writes: none
//
// A BUTTON UNDER A pointer-events-none PARENT, OR A DISABLED ONE WEARING disabled:pointer-events-none, TAKES NO PRESS ON A PHONE AS ON A DESKTOP
// (card c-2775). The phone stylesheet (src/index.css, inside @media (hover: none) and (pointer: coarse)) once set `pointer-events: auto !important`
// on `button, [role="button"], .cursor-pointer`, which beat both the parent's inherited none and the button's own disabled:pointer-events-none, so
// a finger could press what a mouse could not. The app's real stylesheet (verve sheets, tokens.css, src/index.css, through Vite) is drawn on a
// fresh page of the checks browser at 1440x900 (a mouse) and 390x844 (isMobile and hasTouch, so the pointer is coarse). Read on each press:
// computed pointer-events and elementFromPoint at its centre. Held when every press under a none parent computes none and is not hit, and every
// disabled button wearing the class string read off each of the five files (the quoted string on the line holding disabled:pointer-events-none)
// computes none and is not hit. A BROKEN line names each file whose press is still hit. A file that no longer says disabled:pointer-events-none
// has nothing to void and passes. No model call, nothing written outside the case's scratch.

import fs from "node:fs";
import path from "node:path";
import { runCase, held, broken, CannotRun } from "../lib/case.mjs";
import { appStylesheet, REPO } from "../lib/stylesheet_build.mjs";

const UTILITY = "disabled:pointer-events-none";
const PLACES = [
  "src/modules/project-creation-wizard/FolderBrowserModal.tsx",
  "src/shared/ui/buttonVariants.ts",
  "src/modules/upload-runs/UploadsPills.tsx",
  "src/modules/scheduling-report/SchedulingPills.tsx",
  "src/modules/sidebar/SidebarNewChatButton.tsx",
];
const SIZES = [
  { name: "1440x900 (mouse)", width: 1440, height: 900, phone: false },
  { name: "390x844 (finger)", width: 390, height: 844, phone: true },
];
const attr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/** The class tokens of the quoted string (or template piece) holding the utility, read off the file's own line; null when the file has none. */
function classesOf(rel) {
  const lines = fs.readFileSync(path.join(REPO, rel), "utf8").split("\n");
  const line = lines.find((l) => l.includes(UTILITY));
  if (!line) return null;
  const at = line.indexOf(UTILITY);
  const left = Math.max(line.lastIndexOf("'", at), line.lastIndexOf('"', at), line.lastIndexOf("`", at));
  const stops = ["'", '"', "`", "${"].map((q) => line.indexOf(q, at)).filter((i) => i >= 0);
  const right = stops.length ? Math.min(...stops) : line.length;
  return line.slice(left + 1, right).replace(/\$\{[^}]*\}/g, " ").trim().split(/\s+/).filter(Boolean).join(" ");
}

function fixtures() {
  const list = [
    { key: "src/index.css", label: "a button under a pointer-events-none parent", html: '<div class="pointer-events-none"><button type="button">Press</button></div>' },
    { key: "src/index.css", label: "a role=button element under a pointer-events-none parent", html: '<div class="pointer-events-none"><div role="button" tabindex="0">Press</div></div>' },
    { key: "src/index.css", label: "a .cursor-pointer element under a pointer-events-none parent", html: '<div class="pointer-events-none"><div class="cursor-pointer">Press</div></div>' },
    { key: "src/index.css", label: "a disabled button wearing disabled:pointer-events-none", html: `<button type="button" disabled class="${UTILITY}">Press</button>` },
  ];
  const noted = [];
  for (const rel of PLACES) {
    const cls = classesOf(rel);
    if (cls === null) { noted.push(rel); continue; }
    list.push({ key: rel, label: "a disabled button wearing that file's class string", html: `<button type="button" disabled class="${attr(cls)}">Press</button>` });
  }
  return { list, noted };
}

const READ = () => [...document.querySelectorAll("[data-fx]")].map((box) => {
  const el = box.querySelector("button, [role=button], .cursor-pointer");
  el.scrollIntoView({ block: "center" });
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
  return { i: Number(box.getAttribute("data-fx")), computed: getComputedStyle(el).pointerEvents, hit: !!hit && (hit === el || el.contains(hit)), w: Math.round(r.width), h: Math.round(r.height) };
});

runCase(async (t) => {
  const css = await appStylesheet(t);
  const { list, noted } = fixtures();
  const body = list.map((f, i) => `<div data-fx="${i}" style="padding:6px 8px">${f.html}</div>`).join("");
  const page0 = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body>${body}</body></html>`;
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  t.defer(() => browser.close());
  const wrong = new Map(); // place -> the widths where its press still lands (the verdict line is cut at 400 characters: paths lead, detail follows)
  const detail = [];
  for (const size of SIZES) {
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, isMobile: size.phone, hasTouch: size.phone });
    try {
      const page = await context.newPage();
      await page.setContent(page0, { waitUntil: "load" });
      const coarse = await page.evaluate(() => matchMedia("(pointer: coarse)").matches && matchMedia("(hover: none)").matches);
      if (coarse !== size.phone) throw new CannotRun(size.name + ": the emulated pointer is " + (coarse ? "coarse" : "fine") + ", not what the size asks for");
      const rows = await page.evaluate(READ);
      for (const row of rows) {
        const f = list[row.i];
        if (row.w < 4 || row.h < 4) throw new CannotRun(size.name + ": " + f.label + " (" + f.key + ") drew " + row.w + "x" + row.h);
        if (row.computed !== "none" || row.hit) {
          const why = size.name + " " + f.label + " computes pointer-events " + row.computed + (row.hit ? " and is hit at its centre" : "");
          wrong.set(f.key, [...new Set([...(wrong.get(f.key) || []), String(size.width)])]);
          detail.push(why);
        }
      }
    } finally {
      await context.close();
    }
  }
  if (wrong.size) return broken("a press still lands on " + [...wrong].map(([key, widths]) => key + " (" + widths.join("+") + ")").join(", ") + " — " + detail.join("; "));
  return held("under a pointer-events-none parent a button, a role=button and a .cursor-pointer element, and a disabled button wearing each file's class string (" + (PLACES.length - noted.length) + " of " + PLACES.length + " files still carry " + UTILITY + "), all compute none and are not hit, at 1440x900 and 390x844 with a finger");
});