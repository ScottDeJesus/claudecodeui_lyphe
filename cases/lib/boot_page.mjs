// boot_page.mjs — the page index.html serves before the bundle has run, as a case reads it.
//
// Usage:
//   import { SIZES, openBoot, readMark, paintedCorners, themeColorOf, contrast, luminance, closeness } from "../lib/boot_page.mjs";
//   const app = await withPage(t);                       // the checks browser (lib/app.mjs)
//   const page = await openBoot(app, { size, scheme });  // a page of a fresh context of that browser, index.html from disk
//   await page.context().close();
//
// index.html is read from the repo's disk and served under a made-up origin to a page of a fresh context of the app's browser; the entry
// script /src/main.tsx is HELD (never answered, as a slow link leaves it) and every other request is refused. The page is read
// 1.2 s after the response. `scheme` is the device's colour scheme; `prefs` the localStorage "user-preferences" mirror the app
// keeps its kept theme in (src/shared/userSettings.ts).
// Nothing is written outside the browser.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const INDEX = process.env.BOOT_PAGE_INDEX || path.join(REPO, "index.html"); // the override is for proving a case against a hand-made page
export const ORIGIN = "http://boot-page.case";
export const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const SETTLE_MS = 1200;

/** A fresh page of `app`'s browser showing index.html with the bundle still on its way. */
export async function openBoot(app, { size, scheme, prefs = null }) {
  // A context of its own per variant: the app's page lives in an implicit context that opens no second page, and a fresh one
  // starts with no storage left by an earlier variant. Close it with `page.context().close()`.
  const context = await app.context().browser().newContext({ viewport: size, colorScheme: scheme });
  const page = await context.newPage();
  if (prefs) {
    await page.addInitScript(({ origin, prefs }) => {
      if (window.location.origin !== origin) return;
      try { window.localStorage.setItem("user-preferences", prefs); } catch (error) { /* blocked storage */ }
    }, { origin: ORIGIN, prefs });
  }
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "fonts.googleapis.com") return route.fulfill({ contentType: "text/css", body: "" });
    if (url.origin !== ORIGIN) return route.abort();
    if (url.pathname === "/" || url.pathname === "/index.html") {
      return route.fulfill({ contentType: "text/html", body: fs.readFileSync(INDEX) });
    }
    if (url.pathname === "/src/main.tsx") return undefined; // held: the bundle has not arrived
    return route.abort();
  });
  await page.goto(ORIGIN + "/", { waitUntil: "commit" });
  await page.waitForTimeout(SETTLE_MS);
  return page;
}

/** The loading node in #root as data, read in the page; null fields when there is none. */
export function readMark(page) {
  return page.evaluate(() => {
    const root = document.getElementById("root");
    if (!root) return { root: false };
    const marks = Array.from(root.querySelectorAll('[role="status"][data-cloudcli-watchdog]'));
    const counted = Array.from(root.children).filter((c) => !c.hasAttribute("data-cloudcli-watchdog")).length;
    const out = { root: true, marks: marks.length, counted, children: root.children.length, text: root.innerText.trim().slice(0, 120) };
    const m = marks[0];
    if (!m) return out;
    const all = [m].concat(Array.from(m.querySelectorAll("*")));
    const leaves = all.filter((e) => e.children.length === 0 && e.textContent.trim());
    const leaf = leaves[0] || m;
    let opacity = 1;
    for (let e = leaf; e && e !== document.documentElement; e = e.parentElement) opacity *= parseFloat(getComputedStyle(e).opacity);
    const box = m.getBoundingClientRect();
    out.markText = m.innerText.trim().slice(0, 120);
    out.visible = box.width > 0 && box.height > 0 && getComputedStyle(m).visibility !== "hidden";
    out.textInside = leaves.every((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.left >= 0 && r.right <= window.innerWidth + 0.5 && r.top >= 0 && r.bottom <= window.innerHeight + 0.5;
    });
    out.animated = all.some((e) => {
      const s = getComputedStyle(e);
      return (s.animationName !== "none" && parseFloat(s.animationDuration) > 0) || /^(animate|animateTransform|animateMotion|set)$/.test(e.tagName);
    });
    out.color = getComputedStyle(leaf).color;
    out.opacity = opacity;
    return out;
  });
}

/** Whether the card is up, its top below #root's top, and how many role=status nodes and children #root holds. */
export function readRoot(page) {
  return page.evaluate(() => {
    const root = document.getElementById("root");
    const card = root && Array.from(root.querySelectorAll("[data-cloudcli-watchdog]")).find((e) => /not on screen/i.test(e.textContent));
    return {
      children: root ? root.children.length : -1,
      statuses: root ? root.querySelectorAll('[role="status"]').length : -1,
      card: Boolean(card),
      cardTop: card ? Math.round(card.getBoundingClientRect().top - root.getBoundingClientRect().top) : null,
    };
  });
}

/** The theme-color meta's colour as [r,g,b], or null. */
export async function themeColorOf(page) {
  const content = await page.evaluate(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    return meta ? meta.getAttribute("content") : null;
  });
  const hex = /^#([0-9a-f]{6})$/i.exec((content || "").trim());
  if (hex) return { content, rgb: [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) };
  const nums = (content || "").match(/[\d.]+/g);
  if (/^rgb/i.test(content || "") && nums && nums.length >= 3) return { content, rgb: nums.slice(0, 3).map(Number) };
  return { content, rgb: null };
}

/**
 * The colour a person sees at the top-left and the bottom-right corner of the viewport, as [r,g,b]: the first opaque background
 * among the elements stacked at that point, else the browser's own canvas (white; the dark canvas when the document asks for a
 * dark colour-scheme the device grants). Computed styles, not a screenshot: Playwright's screenshot waits for the page's fonts
 * and a page whose bundle is still on its way never settles.
 */
export function paintedCorners(page, size) {
  const points = [[2, 2], [size.width - 6, size.height - 6]];
  return page.evaluate((spots) => spots.map(([x, y]) => {
    const parse = (c) => {
      const n = c.match(/[\d.]+/g) || [];
      return n.length >= 3 ? { rgb: n.slice(0, 3).map(Number), alpha: n.length >= 4 ? Number(n[3]) : 1 } : null;
    };
    for (const el of document.elementsFromPoint(x, y)) {
      const p = parse(getComputedStyle(el).backgroundColor);
      if (p && p.alpha >= 0.99) return p.rgb;
    }
    const scheme = getComputedStyle(document.documentElement).colorScheme;
    const deviceDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const dark = /dark/.test(scheme) && (!/light/.test(scheme) || deviceDark);
    return dark ? [18, 18, 18] : [255, 255, 255];
  }), points);
}

const linear = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

/** WCAG contrast of the mark's text (its colour with alpha and ancestors' opacity) over `canvas`. */
export function contrast(color, opacity, canvas) {
  const nums = (color || "").match(/[\d.]+/g) || [];
  if (nums.length < 3) return 0;
  const alpha = (nums.length >= 4 ? Number(nums[3]) : 1) * opacity;
  const blended = [0, 1, 2].map((i) => Number(nums[i]) * alpha + canvas[i] * (1 - alpha));
  const [a, b] = [luminance(blended), luminance(canvas)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

/** True when two colours are within `tolerance` on every channel. */
export const closeness = (a, b, tolerance = 12) => a.every((v, i) => Math.abs(v - b[i]) <= tolerance);
