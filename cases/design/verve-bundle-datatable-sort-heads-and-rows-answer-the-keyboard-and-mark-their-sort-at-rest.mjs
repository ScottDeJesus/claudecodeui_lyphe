// The Verve bundle's DataTable answers the keyboard and says its sort before the first press, in both copies the
// bundle ships in (design/_ds and design/cerberus/_ds): every sortable head is a button inside its th, the th carries
// aria-sort (none at rest), a faint up-and-down mark stands in the arrow's place until the column is sorted, Tab
// reaches the heads and Enter or Space sorts, a sortable:false head stays plain, and with onRowClick each row is a
// tab stop that Enter and Space press (card c-1209: the cure eis-app's copy took for c-1044, put in the bundle so a
// re-transcription cannot bring the defect back).
//
// Each copy is served from disk to a fresh page of the checks browser under a made-up origin, with React 18.3.1's UMD
// build from the repo's own node_modules, and draws two tables: one with onRowClick, one without. Read at 1440x900
// and 390x844. Nothing is written.
//
// protects: design/_ds/verve-design-system-845c78a0-5042-416e-b31e-e608179402c3/_ds_bundle.js
// protects: design/cerberus/_ds/verve-design-system-845c78a0-5042-416e-b31e-e608179402c3/_ds_bundle.js
// writes: none

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DS = "verve-design-system-845c78a0-5042-416e-b31e-e608179402c3/_ds_bundle.js";
const COPIES = [["design/_ds bundle", "design/_ds/" + DS], ["design/cerberus/_ds bundle", "design/cerberus/_ds/" + DS]];
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const ORIGIN = "http://verve-bundle.case";
const REACT = ["react/umd/react.production.min.js", "react-dom/umd/react-dom.production.min.js"].map((p) => path.join(REPO, "node_modules", p));
const WAIT_MS = 15000;
const SHOWN_PER_PLACE = 2;

const HARNESS = [
  "<!doctype html><html><head><meta charset='utf-8'></head><body><div id='a'></div><div id='b'></div>",
  "<script src='/react.js'></script><script src='/react-dom.js'></script><script src='/bundle.js'></script>",
  "<script>",
  "window.__pressed = [];",
  "var NS = window.VerveDesignSystem_845c78 || {};",
  "if (NS.DataTable) {",
  "  var h = React.createElement;",
  "  var cols = [{ key: 'name', label: 'Name' }, { key: 'tasks', label: 'Tasks', tabular: true }, { key: 'note', label: 'Note', sortable: false }];",
  "  var rows = [{ name: 'Birch', tasks: 3, note: 'b' }, { name: 'Alder', tasks: 9, note: 'a' }, { name: 'Cedar', tasks: 1, note: 'c' }];",
  "  ReactDOM.createRoot(document.getElementById('a')).render(h(NS.DataTable, { columns: cols, rows: rows, onRowClick: function (r) { window.__pressed.push(r.name); } }));",
  "  ReactDOM.createRoot(document.getElementById('b')).render(h(NS.DataTable, { columns: cols, rows: rows }));",
  "  window.__ready = true;",
  "}",
  "</script></body></html>",
].join("");

/** What the two tables show and where focus stands; runs in the page. */
const READ = () => {
  const name = (el) => el.textContent.replace(/[▲▼↕]/g, "").trim();
  const a = document.querySelector("#a table");
  const b = document.querySelector("#b table");
  const heads = {};
  for (const th of a.querySelectorAll("thead th")) {
    const button = th.querySelector("button");
    heads[name(th)] = {
      sort: th.getAttribute("aria-sort"),
      button: !!button,
      rest: th.textContent.indexOf("▲") >= 0 && th.textContent.indexOf("▼") >= 0,
      wide: !!button && button.getBoundingClientRect().width > 0,
    };
  }
  const rowsA = Array.from(a.querySelectorAll("tbody tr"));
  const el = document.activeElement;
  const th = el && el.closest ? el.closest("th") : null;
  const tr = el && el.closest ? el.closest("tbody tr") : null;
  let active = el ? el.tagName : "none";
  if (th && a.contains(th)) active = "head:" + name(th);
  else if (tr && a.contains(tr)) active = "row:" + rowsA.indexOf(tr);
  else if (b.contains(el)) active = "the table without onRowClick";
  return {
    heads,
    first: rowsA[0] && rowsA[0].querySelector("td") ? rowsA[0].querySelector("td").textContent : "",
    rowStops: rowsA.filter((r) => r.tabIndex === 0).length,
    bStops: Array.from(b.querySelectorAll("tbody tr")).filter((r) => r.hasAttribute("tabindex")).length,
    active,
    pressed: window.__pressed.length,
  };
};

// The one page withPage hands back is reused: its browser opens no second page. Each judge adds its route and its
// listeners and takes them off again.
async function judge(page, file, size) {
  const fails = [];
  const errors = [];
  const onError = (error) => errors.push(String(error.message).slice(0, 120));
  let serve = null;
  page.on("pageerror", onError);
  try {
    await page.setViewportSize(size);
    await page.route("**/*", (serve = (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN) return route.abort();
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: HARNESS });
      const served = { "/react.js": REACT[0], "/react-dom.js": REACT[1], "/bundle.js": file }[url.pathname];
      return served ? route.fulfill({ contentType: "application/javascript", body: fs.readFileSync(served) }) : route.fulfill({ status: 404, body: "" });
    }));
    await page.goto(ORIGIN + "/");
    const ready = await page
      .waitForFunction(() => window.__ready === true && !!document.querySelector("#a table") && !!document.querySelector("#b table"), null, { timeout: WAIT_MS })
      .then(() => true, () => false);
    if (!ready) return ["DataTable did not render (" + (errors[0] || "no page error") + ")"];
    let s = await page.evaluate(READ);
    const { Name, Tasks, Note } = s.heads;
    if (!Name || !Tasks || !Note) return ["heads read " + Object.keys(s.heads).join("/")];
    if (!Name.button || !Tasks.button) fails.push("sortable heads hold no button");
    if (Name.sort !== "none" || Tasks.sort !== "none") fails.push("aria-sort at rest " + Name.sort + "/" + Tasks.sort + ", want none");
    if (!Name.rest || !Tasks.rest) fails.push("no resting ▲▼");
    if (Note.sort !== null || Note.button) fails.push("sortable:false head has aria-sort or a button");
    if (Name.button && !Name.wide) fails.push("head button has no width");
    await page.keyboard.press("Tab");
    s = await page.evaluate(READ);
    if (s.active !== "head:Name") fails.push("first Tab lands on " + s.active + ", not the Name head");
    await page.keyboard.press("Enter");
    s = await page.evaluate(READ);
    if (s.heads.Name.sort !== "ascending" || s.first !== "Alder") fails.push("Enter on Name: aria-sort " + s.heads.Name.sort + ", first row " + s.first);
    await page.keyboard.press("Tab");
    s = await page.evaluate(READ);
    if (s.active !== "head:Tasks") fails.push("second Tab lands on " + s.active);
    await page.keyboard.press(" ");
    s = await page.evaluate(READ);
    if (s.heads.Tasks.sort !== "ascending" || s.heads.Name.sort !== "none" || s.first !== "Cedar") fails.push("Space on Tasks: " + s.heads.Name.sort + "/" + s.heads.Tasks.sort + ", first row " + s.first);
    await page.keyboard.press(" ");
    s = await page.evaluate(READ);
    if (s.heads.Tasks.sort !== "descending" || s.first !== "Alder") fails.push("second Space on Tasks: " + s.heads.Tasks.sort + ", first row " + s.first);
    await page.keyboard.press("Tab");
    s = await page.evaluate(READ);
    if (s.rowStops !== 3) fails.push(s.rowStops + " of 3 onRowClick rows are tab stops");
    if (s.active !== "row:0") fails.push("third Tab lands on " + s.active + ", not the first row");
    const before = s.pressed;
    await page.keyboard.press("Enter");
    await page.keyboard.press(" ");
    s = await page.evaluate(READ);
    if (s.pressed - before !== 2) fails.push("Enter and Space pressed the row " + (s.pressed - before) + " of 2 times");
    if (s.bStops !== 0) fails.push(s.bStops + " rows without onRowClick are tab stops");
  } finally {
    if (serve) await page.unroute("**/*", serve);
    page.off("pageerror", onError);
  }
  return fails;
}

runCase(async (t) => {
  for (const file of REACT) if (!fs.existsSync(file)) return cannotRun("React 18's UMD build is not at " + file);
  const seen = new Map();
  const missing = COPIES.filter(([, rel]) => !fs.existsSync(path.join(REPO, rel))).map(([place]) => place + ": the file is gone");
  if (missing.length) return broken(missing.join(" | "));
  const app = await withPage(t, { viewport: SIZES[0] });
  for (const [place, rel] of COPIES) {
    for (const size of SIZES) {
      for (const fail of await judge(app, path.join(REPO, rel), size)) {
        if (!seen.has(place)) seen.set(place, new Map());
        const sizes = seen.get(place).get(fail) || [];
        sizes.push(size.width + "x" + size.height);
        seen.get(place).set(fail, sizes);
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
  return held("both bundle copies at 1440x900 and 390x844: sortable heads are buttons in a th with aria-sort none and a resting ▲▼, Tab reaches them, Enter sorts and Space flips, the sortable:false head is plain, onRowClick rows are tab stops Enter and Space press, rows without it are not");
});
