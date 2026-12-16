// protects: index.html, .verify/lib/whole-check-kit.mjs, .verify/chat-floats-window.mjs, .verify/chat-host-provider.mjs, .verify/palette-applications-group.mjs, electron/launcher/index.html, public/api-docs.html, public/clear-cache.html
// writes: none
//
// The Google fonts stylesheet in index.html's <head> must not hold the first paint. With fonts.googleapis.com HELD (never
// answered, as a slow link or an unreachable Google leaves it) and /src/main.tsx held, the page still paints within 1.5 s
// (first-contentful-paint read from the page) with the static loading line showing, at 1440x900 and 390x844, light and
// dark. Unlike lib/boot_page.mjs's openBoot, this case does not answer the fonts link with an empty stylesheet. Once Google
// answers, the link is a live stylesheet (its media no longer print) and a <noscript> link stands for a browser without
// script. The four verify kits that swap that link for a data: stylesheet find it by a selector they spell themselves: that
// selector, read out of each file, must still match a link of the page. No other tracked page links the stylesheet blocking.
// (card: on a slow phone the app stays blank while waiting for an outside font service)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { INDEX, ORIGIN, SIZES } from "../lib/boot_page.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PAINT_LIMIT_MS = 1500;
const WAIT_MS = 2500;
const KITS = [".verify/lib/whole-check-kit.mjs", ".verify/chat-floats-window.mjs", ".verify/chat-host-provider.mjs", ".verify/palette-applications-group.mjs"];
const OTHER_PAGES = ["electron/launcher/index.html", "public/api-docs.html", "public/clear-cache.html"];

async function openWith(app, { size, scheme, fonts }) {
  const context = await app.context().browser().newContext({ viewport: size, colorScheme: scheme });
  const page = await context.newPage();
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "fonts.googleapis.com") {
      return fonts === "held" ? undefined : route.fulfill({ contentType: "text/css", body: "" }); // held: never answered
    }
    if (url.origin !== ORIGIN) return route.abort();
    if (url.pathname === "/" || url.pathname === "/index.html") return route.fulfill({ contentType: "text/html", body: fs.readFileSync(INDEX) });
    if (url.pathname === "/src/main.tsx") return undefined; // the bundle has not arrived
    return route.abort();
  });
  await page.goto(ORIGIN + "/", { waitUntil: "commit" });
  await page.waitForTimeout(WAIT_MS);
  return page;
}

const blockingFontsTags = (html) =>
  (html.match(/<link\b[^>]*fonts\.googleapis\.com\/css[^>]*>/gi) || []).filter((tag) => /rel\s*=\s*["']?stylesheet/i.test(tag) && !/\bmedia\s*=/i.test(tag));

runCase(async (t) => {
  const app = await withPage(t);
  const fails = [];
  let selectorsChecked = false;
  for (const size of SIZES) {
    for (const scheme of ["light", "dark"]) {
      const where = size.width + "x" + size.height + " " + scheme;
      const page = await openWith(app, { size, scheme, fonts: "held" });
      try {
        const seen = await page.evaluate(() => {
          const e = performance.getEntriesByName("first-contentful-paint")[0];
          const mark = document.querySelector('#root [role="status"]');
          const box = mark ? mark.getBoundingClientRect() : null;
          return { fcp: e ? Math.round(e.startTime) : null, line: Boolean(box && box.width > 0 && box.height > 0), text: mark ? mark.innerText.trim().slice(0, 60) : "" };
        });
        if (seen.fcp === null) fails.push("index.html " + where + ": nothing painted " + WAIT_MS + " ms after the response with fonts.googleapis.com held (the stylesheet link holds the first paint)");
        else if (seen.fcp > PAINT_LIMIT_MS) fails.push("index.html " + where + ": first paint at " + seen.fcp + " ms with the fonts stylesheet held, over " + PAINT_LIMIT_MS);
        if (!seen.line) fails.push("index.html " + where + ": the loading line has no box with the fonts stylesheet held");
        if (!selectorsChecked) {
          selectorsChecked = true;
          for (const rel of KITS) {
            const file = path.join(REPO, rel);
            const m = fs.existsSync(file) ? /querySelectorAll\('([^']*fonts\.googleapis\.com[^']*)'\)/.exec(fs.readFileSync(file, "utf8")) : null;
            if (!m) { fails.push(rel + ": no querySelectorAll('…fonts.googleapis.com…') swap of the fonts link found"); continue; }
            const n = await page.evaluate((sel) => document.querySelectorAll(sel).length, m[1]);
            if (!n) fails.push(rel + ": its selector " + m[1] + " matches no link of index.html, so its data: stub would not reach the fonts link");
          }
        }
      } finally {
        await page.context().close();
      }
    }
  }
  const answered = await openWith(app, { size: SIZES[1], scheme: "dark", fonts: "answered" });
  try {
    const links = await answered.evaluate(() =>
      Array.from(document.querySelectorAll('link[rel="stylesheet"][href*="fonts.googleapis.com/css"]')).map((l) => ({ media: l.media, sheet: Boolean(l.sheet) })));
    if (!links.length) fails.push("index.html: no stylesheet link to fonts.googleapis.com/css in the page");
    for (const l of links) if (l.media === "print" || !l.sheet) fails.push("index.html: the fonts link stays media=" + l.media + " (sheet " + l.sheet + ") after Google answered");
  } finally {
    await answered.context().close();
  }
  const html = fs.readFileSync(INDEX, "utf8");
  if (!/<noscript>[\s\S]*?fonts\.googleapis\.com\/css[\s\S]*?<\/noscript>/i.test(html)) fails.push("index.html: no <noscript> fallback link to the fonts stylesheet");
  for (const rel of ["index.html"].concat(OTHER_PAGES)) {
    const file = path.join(REPO, rel);
    if (!fs.existsSync(file)) continue;
    const tags = blockingFontsTags(fs.readFileSync(file, "utf8"));
    if (tags.length) fails.push(rel + ": " + tags.length + " render-blocking link to fonts.googleapis.com/css (rel=stylesheet, no media)");
  }
  if (fails.length) return broken(fails.slice(0, 3).join(" | ") + (fails.length > 3 ? " | +" + (fails.length - 3) + " more" : ""));
  return held("with fonts.googleapis.com held, index.html painted inside " + PAINT_LIMIT_MS + " ms with the loading line at both sizes in light and dark; the fonts link goes live once answered, has a noscript fallback, matches the four verify kits' selectors, and no tracked page links it render-blocking");
});