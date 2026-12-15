// sheet_preview.mjs — the Files tab's SheetPreview (src/modules/document-preview/SheetPreview.tsx), or a copy of it, built
// from disk with the repo's esbuild (SheetJS bundled in; the view's two frame imports — @/shared/ui and the document frame's
// context — stood in for) and drawn with React 18.3.1's UMD build on a fresh page of the checks browser under a made-up
// origin, at one size per call. The workbooks it draws are made in memory with the repo's own xlsx. Nothing is written.
//
//   const page = await openPage(t);
//   const drawn = await drawSheet(page, file, workbookFromB3(), size);  // { grid: { letters, rows: [{ num, cells }], footer }, errors } or { fail }
//   addressOf(drawn.grid, "name")                                       // "B3": the column letter over the cell and the row number beside it

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CannotRun } from "./case.mjs";

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const REL = "src/modules/document-preview/SheetPreview.tsx";
export const SCAFFOLD_REL = ".verify/cfep/scaffold-3/SheetPreview.tsx";
export const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
export const sizeName = (size) => size.width + "x" + size.height;

const ORIGIN = "http://sheet-preview.case";
const WAIT_MS = 20000;
const req = createRequire(path.join(REPO, "package.json"));
const REACT = ["react/umd/react.production.min.js", "react-dom/umd/react-dom.production.min.js"].map((p) => path.join(REPO, "node_modules", p));
const firstLine = (error) => String(error?.message ?? error).split("\n")[0].slice(0, 200);

/** The first React UMD file that is not on disk, or null. */
export const missingReact = () => REACT.find((file) => !fs.existsSync(file)) || null;

/** A Chromium page of the repo's own playwright, closed when the case ends. */
export async function openPage(t) {
  let chromium;
  try {
    ({ chromium } = req("playwright"));
  } catch (error) {
    throw new CannotRun("the repo's playwright would not load — " + firstLine(error));
  }
  const browser = await chromium.launch();
  t.defer(() => browser.close());
  return browser.newPage({ viewport: SIZES[0] });
}

function xlsx() {
  try {
    return req("xlsx");
  } catch (error) {
    throw new CannotRun("the repo's xlsx would not load — " + firstLine(error));
  }
}

function book(X, sheet, name) {
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, sheet, name);
  return { kind: "sheet", name: name.toLowerCase() + ".xlsx", base64: Buffer.from(X.write(wb, { type: "buffer", bookType: "xlsx" })).toString("base64") };
}

/** One sheet, 'Parts', whose used range is B3:C5 — the <dimension> Excel writes for a sheet whose first used cell is B3. */
export function workbookFromB3() {
  const X = xlsx();
  const sheet = { B3: { t: "s", v: "name" }, C3: { t: "s", v: "qty" }, B4: { t: "s", v: "bolt" }, C4: { t: "n", v: 7 }, B5: { t: "s", v: "nut" }, C5: { t: "n", v: 9 }, "!ref": "B3:C5" };
  return book(X, sheet, "Parts");
}

/** One sheet, 'Rooms', whose used range is A1:B2. */
export function workbookFromA1() {
  const X = xlsx();
  const sheet = { A1: { t: "s", v: "id" }, B1: { t: "s", v: "room" }, A2: { t: "n", v: 1 }, B2: { t: "s", v: "Kitchen" }, "!ref": "A1:B2" };
  return book(X, sheet, "Rooms");
}

/** A CSV, which always starts at A1. */
export const CSV_FROM_A1 = { kind: "delimited", name: "rooms.csv", text: "room,reading\nKitchen,18.2\n" };

const JSX_RUNTIME = /\/jsx-(dev-)?runtime$/;
const JSX_SHIM =
  "var R=window.React;" +
  "function props(p,k){var q=Object.assign({},p);if(k!==undefined)q.key=k;return q}" +
  "function jsx(t,p,k){return R.createElement(t,props(p,k))}" +
  "function jsxs(t,p,k){var q=props(p,k),c=q.children;delete q.children;return R.createElement.apply(null,[t,q].concat(c))}" +
  "module.exports={jsx:jsx,jsxs:jsxs,jsxDEV:jsx,Fragment:R.Fragment}";
// The frame around the view, stood in for: the grid is what is judged, not the kit's tabs or the frame's states.
const STUBS = {
  "@/shared/ui":
    "var R=window.React;" +
    "module.exports={" +
    "Tabs:function(p){return R.createElement('div',{role:'tablist'},(p.tabs||[]).map(function(x){return R.createElement('button',{key:x.id,role:'tab',type:'button'},x.label)}))}," +
    "Spinner:function(p){return R.createElement('div',{'data-spinner':''},p.label)}," +
    "EmptyState:function(p){return R.createElement('div',{'data-empty':''},p.title)}}",
  "@/modules/document-preview/DocumentPreview":
    "var R=window.React;module.exports={DocumentFrameContext:R.createContext({reportFailure:function(c){window.__failure=String((c&&c.message)||c)}})}",
};

const built = new Map();
async function build(file) {
  if (built.has(file)) return built.get(file);
  let esbuild = null;
  for (const load of [() => req("esbuild"), () => createRequire(req.resolve("tsx"))("esbuild")]) {
    try {
      esbuild = load();
      break;
    } catch {}
  }
  if (!esbuild) throw new CannotRun("the repo has no esbuild, at its root or through tsx");
  const out = await esbuild.build({
    entryPoints: [file], bundle: true, write: false, format: "iife", globalName: "__SP", target: "es2020", platform: "browser", logLevel: "silent",
    jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment", tsconfig: path.join(REPO, "tsconfig.json"),
    nodePaths: [path.join(REPO, "node_modules")],
    plugins: [{
      name: "frame-and-react-from-window",
      setup(b) {
        b.onResolve({ filter: /^react(-dom)?(\/.*)?$/ }, (a) => ({ path: a.path, namespace: "window-react" }));
        b.onResolve({ filter: /^@\/(shared\/ui|modules\/document-preview\/DocumentPreview)$/ }, (a) => ({ path: a.path, namespace: "frame-stub" }));
        b.onResolve({ filter: /^(fs|stream|crypto|path|os)$/ }, (a) => ({ path: a.path, namespace: "node-empty" }));
        b.onLoad({ filter: /.*/, namespace: "window-react" }, (a) => ({
          contents: a.path.startsWith("react-dom") ? "module.exports = window.ReactDOM" : JSX_RUNTIME.test(a.path) ? JSX_SHIM : "module.exports = window.React",
          loader: "js",
        }));
        b.onLoad({ filter: /.*/, namespace: "frame-stub" }, (a) => ({ contents: STUBS[a.path], loader: "js" }));
        b.onLoad({ filter: /.*/, namespace: "node-empty" }, () => ({ contents: "module.exports = {}", loader: "js" }));
      },
    }],
  });
  const code = out.outputFiles[0].text;
  built.set(file, code);
  return code;
}

const harness = (fixture) =>
  "<!doctype html><html><head><meta charset='utf-8'></head><body style='margin:0'>" +
  "<div id='root' style='height:600px;display:flex;flex-direction:column'></div>" +
  "<script src='/react.js'></script><script src='/react-dom.js'></script><script src='/sp.js'></script><script>" +
  "var F=" + JSON.stringify(fixture).replace(/</g, "\\u003c") + ";" +
  "var blob;if(F.base64){var s=atob(F.base64),u=new Uint8Array(s.length);for(var i=0;i<s.length;i++)u[i]=s.charCodeAt(i);blob=new Blob([u])}" +
  "else{blob=new Blob([F.text],{type:'text/csv'})}" +
  "var C=(window.__SP||{}).SheetPreview;" +
  "if(C){ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(C,{kind:F.kind,name:F.name,blob:blob}));window.__ready=true}" +
  "</script></body></html>";

/** The grid as drawn; runs in the page. */
const READ = () => {
  const root = document.getElementById("root");
  const table = root.querySelector("table");
  if (!table) return { table: false, failure: window.__failure || null, text: root.innerText.slice(0, 160) };
  const head = table.querySelector("thead tr:last-child");
  const letters = head ? Array.from(head.children).slice(1).map((c) => c.textContent.trim()) : [];
  const rows = Array.from(table.querySelectorAll("tbody tr")).map((tr) => {
    const cells = Array.from(tr.children);
    return { num: (cells[0] ? cells[0].textContent : "").trim().replace(/,/g, ""), cells: cells.slice(1).map((c) => c.textContent.trim()) };
  });
  const region = table.closest("[role=region]");
  const footer = region && region.nextElementSibling ? region.nextElementSibling.textContent.trim() : null;
  return { table: true, letters, rows, footer };
};

/** Draw SheetPreview from file on one fixture at size: { grid, errors } or { fail }. */
export async function drawSheet(page, file, fixture, size) {
  let code;
  try {
    code = await build(file);
  } catch (error) {
    if (error instanceof CannotRun) throw error;
    return { fail: "it would not build — " + firstLine(error) };
  }
  const errors = [];
  const onError = (error) => errors.push(String(error.message).slice(0, 160));
  let serve = null;
  page.on("pageerror", onError);
  try {
    await page.setViewportSize(size);
    await page.route("**/*", (serve = (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN) return route.abort();
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: harness(fixture) });
      if (url.pathname === "/sp.js") return route.fulfill({ contentType: "application/javascript", body: code });
      const served = { "/react.js": REACT[0], "/react-dom.js": REACT[1] }[url.pathname];
      return served ? route.fulfill({ contentType: "application/javascript", body: fs.readFileSync(served) }) : route.fulfill({ status: 404, body: "" });
    }));
    await page.goto(ORIGIN + "/");
    const settled = await page
      .waitForFunction(() => window.__failure || document.querySelector("#root table") || document.querySelector("#root [data-empty]"), null, { timeout: WAIT_MS })
      .then(() => true, () => false);
    if (!settled) return { fail: "SheetPreview drew no grid (" + (errors[0] || "no page error") + ")" };
    const grid = await page.evaluate(READ);
    if (!grid.table) return { fail: "SheetPreview drew no table (" + (grid.failure || grid.text || "empty") + ")" };
    return { grid, errors };
  } finally {
    if (serve) await page.unroute("**/*", serve);
    page.off("pageerror", onError);
  }
}

/** Where the grid draws a cell's text: the column letter over it and the row number beside it ("B3"), or null. */
export function addressOf(grid, text) {
  for (const row of grid.rows) {
    const at = row.cells.indexOf(text);
    if (at >= 0) return (grid.letters[at] || "?") + row.num;
  }
  return null;
}