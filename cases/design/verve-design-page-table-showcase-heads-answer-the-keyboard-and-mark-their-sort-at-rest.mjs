// The Verve design pages' sortable-table showcases answer the keyboard and say their sort before the first press:
// in Verve Design System.dc.html (a th per head) and Verve Standard.dc.html (a grid div per head), the four heads of
// the "Data table · sortable" showcase each carry aria-sort (the sorted one ascending, the rest none), each holds a
// button that is a tab stop, an unsorted head shows a resting up-and-down mark, Tab walks from head to head, Enter
// sorts the focused head and Space flips it (card c-1209: the pages match the cured Verve bundle).
//
// Each page is served from ~/.claude/design/verve to a fresh page of the checks browser under a made-up origin; the
// React 18.3.1 UMD files support.js asks unpkg for are answered from the repo's own node_modules, Babel is read from
// unpkg as the page asks, and every other outside request (fonts) is refused. Read at 1440x900 and 390x844. Nothing
// is written.
//
// protects: /home/lyphe/.claude/design/verve/
// writes: none

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const VERVE = "/home/lyphe/.claude/design/verve";
const PAGES = ["Verve Design System.dc.html", "Verve Standard.dc.html"];
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const ORIGIN = "http://verve-pages.case";
const FROM_DISK = {
  "/react@18.3.1/umd/react.production.min.js": path.join(REPO, "node_modules/react/umd/react.production.min.js"),
  "/react-dom@18.3.1/umd/react-dom.production.min.js": path.join(REPO, "node_modules/react-dom/umd/react-dom.production.min.js"),
};
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".jpg": "image/jpeg" };
const WAIT_MS = 25000;
const SHOWN_PER_PLACE = 2;

/** The showcase's heads as data; with a head's name, focuses that head's button first. Runs in the page. */
const STATE = (focus) => {
  const all = (root) => {
    const out = [];
    const walk = (node) => {
      for (const el of node.querySelectorAll("*")) {
        out.push(el);
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    walk(root);
    return out;
  };
  const label = all(document).find((el) => el.children.length === 0 && el.textContent.trim() === "Data table · sortable");
  if (!label || !label.parentElement) return null;
  const name = (el) => el.textContent.replace(/[▲▼↕]/g, "").trim();
  const press = (el) => (el.tagName === "BUTTON" ? el : el.querySelector("button"));
  const heads = all(label.parentElement).filter((el) => el.hasAttribute("aria-sort"));
  if (focus) {
    const head = heads.find((el) => name(el) === focus);
    const button = head ? press(head) : null;
    if (button) {
      button.scrollIntoView({ block: "center" });
      button.focus();
    }
  }
  let active = document.activeElement;
  while (active && active.shadowRoot && active.shadowRoot.activeElement) active = active.shadowRoot.activeElement;
  return {
    heads: heads.map((el) => {
      const button = press(el);
      return {
        name: name(el),
        sort: el.getAttribute("aria-sort"),
        stop: !!button && button.tabIndex >= 0,
        rest: el.textContent.indexOf("▲") >= 0 && el.textContent.indexOf("▼") >= 0,
        focused: !!active && (el === active || el.contains(active)),
      };
    }),
  };
};

// The one page withPage hands back is reused: its browser opens no second page. Each judge adds its route and its
// listeners and takes them off again.
async function judge(page, page_name, size) {
  const errors = [];
  const unreached = [];
  const onError = (error) => errors.push(String(error.message).slice(0, 120));
  const onFailed = (request) => {
    if (new URL(request.url()).hostname === "unpkg.com") unreached.push(request.url());
  };
  let serve = null;
  page.on("pageerror", onError);
  page.on("requestfailed", onFailed);
  try {
    await page.setViewportSize(size);
    await page.route("**/*", (serve = (route) => {
      const url = new URL(route.request().url());
      if (url.origin === ORIGIN) {
        const file = path.resolve(VERVE, decodeURIComponent(url.pathname).replace(/^[/]+/, ""));
        if (!file.startsWith(VERVE + "/") || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
        return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: fs.readFileSync(file) });
      }
      if (url.hostname === "unpkg.com") {
        const local = FROM_DISK[url.pathname];
        if (local && fs.existsSync(local)) return route.fulfill({ contentType: "application/javascript", headers: { "access-control-allow-origin": "*" }, body: fs.readFileSync(local) });
        return route.continue();
      }
      return route.abort();
    }));
    await page.goto(ORIGIN + "/" + encodeURIComponent(page_name), { waitUntil: "domcontentloaded" });
    const drawn = await page.waitForFunction(STATE, null, { timeout: WAIT_MS }).then(() => true, () => false);
    if (!drawn) {
      if (unreached.length) return { cannot: page_name + " could not read " + unreached[0] };
      if (errors.length) return { fails: ["the page did not draw its showcase (" + errors[0] + ")"] };
      return { cannot: page_name + " drew no Data table · sortable showcase in " + WAIT_MS / 1000 + " s" };
    }
    const fails = [];
    let s = await page.evaluate(STATE, null);
    const heads = s.heads;
    if (heads.length !== 4) fails.push(heads.length + " heads carry aria-sort, want 4");
    if (heads.length === 0) return { fails: fails.concat(["so no head is a sortable button"]) };
    if (heads.some((h) => !h.stop)) fails.push("a head holds no tab-stop button");
    const sorted = heads.findIndex((h) => h.sort === "ascending");
    const unsorted = heads.filter((h) => h.sort === "none");
    if (sorted < 0 || unsorted.length !== heads.length - 1) fails.push("aria-sort at rest reads " + heads.map((h) => h.sort).join("/") + ", want one ascending and the rest none");
    if (unsorted.some((h) => !h.rest)) fails.push("an unsorted head shows no resting ▲▼");
    if (heads.length < 2) return { fails };
    const from = heads[Math.max(sorted, 0)].name;
    const next = heads[(Math.max(sorted, 0) + 1) % heads.length].name;
    await page.evaluate(STATE, from);
    await page.keyboard.press("Tab");
    s = await page.evaluate(STATE, null);
    const at = s.heads.find((h) => h.focused);
    if (!at || at.name !== next) fails.push("Tab from " + from + " lands on " + (at ? at.name : "no head") + ", not " + next);
    await page.evaluate(STATE, next);
    await page.keyboard.press("Enter");
    s = await page.evaluate(STATE, null);
    const after = (n) => (s.heads.find((h) => h.name === n) || {}).sort;
    if (after(next) !== "ascending" || after(from) !== "none") fails.push("Enter on " + next + ": " + from + " " + after(from) + ", " + next + " " + after(next));
    await page.keyboard.press(" ");
    s = await page.evaluate(STATE, null);
    if (after(next) !== "descending") fails.push("Space on " + next + " reads " + after(next) + ", want descending");
    return { fails };
  } finally {
    if (serve) await page.unroute("**/*", serve);
    page.off("pageerror", onError);
    page.off("requestfailed", onFailed);
  }
}

runCase(async (t) => {
  for (const file of Object.values(FROM_DISK)) if (!fs.existsSync(file)) return cannotRun("React 18's UMD build is not at " + file);
  const missing = PAGES.filter((p) => !fs.existsSync(path.join(VERVE, p))).map((p) => p + ": the file is gone");
  if (missing.length) return broken(missing.join(" | "));
  const app = await withPage(t, { viewport: SIZES[0] });
  const seen = new Map();
  for (const page_name of PAGES) {
    for (const size of SIZES) {
      const answer = await judge(app, page_name, size);
      if (answer.cannot) return cannotRun(answer.cannot);
      for (const fail of answer.fails) {
        if (!seen.has(page_name)) seen.set(page_name, new Map());
        const sizes = seen.get(page_name).get(fail) || [];
        sizes.push(size.width + "x" + size.height);
        seen.get(page_name).set(fail, sizes);
      }
    }
  }
  const parts = [];
  for (const [place, fails] of seen) {
    const said = Array.from(fails).map(([fail, sizes]) => (sizes.length === SIZES.length ? fail : fail + " (" + sizes.join(",") + ")"));
    const more = said.length > SHOWN_PER_PLACE ? "; +" + (said.length - SHOWN_PER_PLACE) + " more" : "";
    parts.push(place + ": " + said.slice(0, SHOWN_PER_PLACE).join("; ") + more);
  }
  if (parts.length) return broken(parts.join(" | "));
  return held("both Verve pages at 1440x900 and 390x844: the sortable showcase's four heads carry aria-sort (one ascending, the rest none with a resting ▲▼), each holds a tab-stop button, Tab walks head to head, Enter sorts and Space flips");
});
