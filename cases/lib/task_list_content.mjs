// task_list_content.mjs — chat's TaskListContent (src/modules/chat/tools/ContentRenderers/TaskListContent.tsx) built from
// disk with the repo's esbuild (from the root or through tsx; its typescript when neither has it) and drawn with React 18.3.1's UMD build on a fresh
// page of the checks browser under a made-up origin: one root per content string, at one size per call. Nothing is written.
//
//   const page = await openPage(t);
//   const drawn = await drawAt(page, file, [content], size, dev);   // { roots: [{ rows, head }], errors, logged } or { fail }
//
// A row is the element around one leaf reading "#<digits>": its id, the status its badge reads ("pending", "in progress",
// "completed", or null) and its whole text. `dev` draws with React's development build, so a duplicate key is logged.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CannotRun } from "./case.mjs";

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const REL = "src/modules/chat/tools/ContentRenderers/TaskListContent.tsx";
export const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
export const sizeName = (size) => size.width + "x" + size.height;

const ORIGIN = "http://task-list-content.case";
const WAIT_MS = 15000;
const req = createRequire(path.join(REPO, "package.json"));
const reactFiles = (dev) =>
  [`react/umd/react.${dev ? "development" : "production.min"}.js`, `react-dom/umd/react-dom.${dev ? "development" : "production.min"}.js`].map((p) =>
    path.join(REPO, "node_modules", p),
  );
const firstLine = (error) => String(error?.message ?? error).split("\n")[0].slice(0, 200);

/** The first React UMD file of the build asked for that is not on disk, or null. */
export function missingReact(dev) {
  return reactFiles(dev).find((file) => !fs.existsSync(file)) || null;
}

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

// The tsconfig's "jsx": "react-jsx" wins over the build's jsx options, so the bundle imports react/jsx-runtime, which the
// UMD build does not carry: jsx/jsxs are answered with createElement (jsxs spreads its static children, as React does).
const JSX_RUNTIME = /\/jsx-(dev-)?runtime$/;
const JSX_SHIM =
  "var R=window.React;" +
  "function props(p,k){var q=Object.assign({},p);if(k!==undefined)q.key=k;return q}" +
  "function jsx(t,p,k){return R.createElement(t,props(p,k))}" +
  "function jsxs(t,p,k){var q=props(p,k),c=q.children;delete q.children;return R.createElement.apply(null,[t,q].concat(c))}" +
  "module.exports={jsx:jsx,jsxs:jsxs,jsxDEV:jsx,Fragment:R.Fragment}";

/** The component file as one classic script that leaves its exports on window.__TL, React read from window. */
async function build(file) {
  let esbuild = null;
  // esbuild is not hoisted to the repo root (vite 8 bundles with rolldown); tsx carries its own, which keeps the bundling
  // branch (and the tsconfig's path aliases) in use instead of the typescript fallback that knows only react.
  for (const load of [() => req("esbuild"), () => createRequire(req.resolve("tsx"))("esbuild")]) {
    try {
      esbuild = load();
      break;
    } catch {}
  }
  if (esbuild) {
    const out = await esbuild.build({
      entryPoints: [file], bundle: true, write: false, format: "iife", globalName: "__TL", target: "es2020", logLevel: "silent",
      jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment", tsconfig: path.join(REPO, "tsconfig.json"),
      plugins: [{
        name: "react-from-window",
        setup(b) {
          b.onResolve({ filter: /^react(-dom)?(\/.*)?$/ }, (a) => ({ path: a.path, namespace: "window-react" }));
          b.onLoad({ filter: /.*/, namespace: "window-react" }, (a) => ({
            contents: a.path.startsWith("react-dom") ? "module.exports = window.ReactDOM" : JSX_RUNTIME.test(a.path) ? JSX_SHIM : "module.exports = window.React",
            loader: "js",
          }));
        },
      }],
    });
    return out.outputFiles[0].text;
  }
  let ts;
  try {
    ts = req("typescript");
  } catch (error) {
    throw new CannotRun("neither esbuild nor typescript loads from the repo — " + firstLine(error));
  }
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    fileName: path.basename(file),
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, esModuleInterop: true },
  }).outputText;
  return "var __TL=(function(){var module={exports:{}},exports=module.exports;var require=function(n){if(/^react/.test(n))return window.React;throw new Error('TaskListContent imports '+n)};\n" + js + "\nreturn module.exports;})();";
}

const harness = (contents) =>
  "<!doctype html><html><head><meta charset='utf-8'></head><body>" +
  contents.map((_, i) => "<div id='r" + i + "'></div>").join("") +
  "<script src='/react.js'></script><script src='/react-dom.js'></script><script src='/tl.js'></script><script>" +
  "window.__contents=" + JSON.stringify(contents).replace(/</g, "\\u003c") + ";" +
  "var C=(window.__TL||{}).TaskListContent;" +
  "if(C){window.__contents.forEach(function(c,i){ReactDOM.createRoot(document.getElementById('r'+i)).render(React.createElement(C,{content:c}));});window.__ready=true;}" +
  "</script></body></html>";

/** What each root draws; runs in the page. */
const READ = () =>
  window.__contents.map((_, i) => {
    const root = document.getElementById("r" + i);
    const leaves = (x) => Array.from(x.querySelectorAll("*")).filter((el) => el.children.length === 0);
    const idsIn = (x) => leaves(x).filter((el) => /^#\d+$/.test(el.textContent.trim()));
    const rows = idsIn(root).map((el) => {
      let row = el;
      while (row.parentElement && row.parentElement !== root && idsIn(row.parentElement).length === 1) row = row.parentElement;
      const words = leaves(row).map((l) => l.textContent.trim().toLowerCase());
      const status = words.find((s) => s === "pending" || s === "in progress" || s === "completed") || null;
      return { id: el.textContent.trim().slice(1), status, text: row.textContent };
    });
    const head = /(\d+)\s*\/\s*(\d+)\s*completed/.exec(root.textContent);
    return { rows, head: head ? head[1] + "/" + head[2] : null };
  });

/** Draw TaskListContent from file once per content string at size; { roots, errors, logged } or { fail }. */
export async function drawAt(page, file, contents, size, dev) {
  let code;
  try {
    code = await build(file);
  } catch (error) {
    if (error instanceof CannotRun) throw error;
    return { fail: "it would not build — " + firstLine(error) };
  }
  const react = reactFiles(dev);
  const errors = [];
  const logged = [];
  const onError = (error) => errors.push(String(error.message).slice(0, 160));
  const onConsole = (message) => {
    if (message.type() === "error") logged.push(message.text().slice(0, 300));
  };
  let serve = null;
  page.on("pageerror", onError);
  page.on("console", onConsole);
  try {
    await page.setViewportSize(size);
    await page.route("**/*", (serve = (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN) return route.abort();
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: harness(contents) });
      if (url.pathname === "/tl.js") return route.fulfill({ contentType: "application/javascript", body: code });
      const served = { "/react.js": react[0], "/react-dom.js": react[1] }[url.pathname];
      return served ? route.fulfill({ contentType: "application/javascript", body: fs.readFileSync(served) }) : route.fulfill({ status: 404, body: "" });
    }));
    await page.goto(ORIGIN + "/");
    const ready = await page
      .waitForFunction((n) => window.__ready === true && Array.from({ length: n }, (_, i) => document.getElementById("r" + i)).every((r) => r && r.childElementCount > 0), contents.length, { timeout: WAIT_MS })
      .then(() => true, () => false);
    if (!ready) return { fail: "TaskListContent did not draw (" + (errors[0] || "no page error") + ")" };
    return { roots: await page.evaluate(READ), errors, logged };
  } finally {
    if (serve) await page.unroute("**/*", serve);
    page.off("pageerror", onError);
    page.off("console", onConsole);
  }
}