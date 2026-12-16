// git_panel_rows.mjs — the git panel's changed-file rows (src/modules/git-panel/changes/ChangesReadOnlyView.tsx) and a commit's
// file list (src/modules/git-panel/history/CommitHistoryItem.tsx) built from disk with the repo's esbuild and drawn with React
// 18.3.1's UMD build and the repo's own Tailwind stylesheet (lib/stylesheet_build.mjs) on a fresh page of the checks browser under
// a made-up origin, at one size per call. Nothing is written outside the case's scratch.
//
//   const assets = await prepare(t);                       // { js, css } or { fail } (a build error is the case's finding)
//   const page = await openPage(t);
//   const problems = await draw(page, assets, size, "changes", { steps: [...] }, scan)   // see the cases
//
// scan({ scope, names, desktop }) reads the page: for each name the text node(s) holding it inside the scope (row | header |
// commit) must lie whole inside every horizontal clip above them and inside the screen, and nothing is hidden.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { CannotRun } from "./case.mjs";
import { REPO, SIZES, missingReact, openPage, sizeName } from "./task_list_content.mjs";
import { buildStylesheet } from "./stylesheet_build.mjs";
export { REPO, SIZES, missingReact, openPage, sizeName };

export const ROW = "src/modules/git-panel/changes/ChangesReadOnlyView.tsx (a changed-file row)";
export const HEADER = "src/modules/git-panel/changes/ChangesReadOnlyView.tsx (an opened row's path header)";
export const COMMIT = "src/modules/git-panel/history/CommitHistoryItem.tsx (a commit's file list)";

const ORIGIN = "http://git-panel-rows.case";
const WAIT_MS = 15000;
const req = createRequire(path.join(REPO, "package.json"));
const firstLine = (error) => String(error?.message ?? error).split("\n")[0].slice(0, 300);
const reactFile = (name) => path.join(REPO, "node_modules", name);

const JSX_SHIM =
  "var R=window.React;" +
  "function p(q,k){q=Object.assign({},q);if(k!==undefined)q.key=k;return q}" +
  "function jsx(t,q,k){return R.createElement(t,p(q,k))}" +
  "function jsxs(t,q,k){q=p(q,k);var c=q.children;delete q.children;return R.createElement.apply(null,[t,q].concat(c))}" +
  "module.exports={jsx:jsx,jsxs:jsxs,jsxDEV:jsx,Fragment:R.Fragment}";
const I18N =
  "function t(k,o){return typeof o==='string'?o:(o&&o.defaultValue)||String(k)}" +
  "var R=window.React;" +
  "var inst={t:t,language:'en',use:function(){return inst},init:function(){return inst},on:function(){},off:function(){}};" +
  "module.exports={t:t,default:inst,useTranslation:function(){return{t:t,i18n:inst}},Trans:function(p){return p.children||null}," +
  "initReactI18next:{type:'3rdParty',init:function(){}},I18nextProvider:function(p){return p.children},withTranslation:function(){return function(c){return c}}}";

const entry = () =>
  "import ChangesReadOnlyView from '" + path.join(REPO, "src/modules/git-panel/changes/ChangesReadOnlyView.tsx") + "';\n" +
  "import CommitHistoryItem from '" + path.join(REPO, "src/modules/git-panel/history/CommitHistoryItem.tsx") + "';\n" +
  "window.__G = { ChangesReadOnlyView, CommitHistoryItem };\n";

function loadEsbuild() {
  for (const load of [() => req("esbuild"), () => createRequire(req.resolve("tsx"))("esbuild")]) {
    try {
      return load();
    } catch {}
  }
  throw new CannotRun("esbuild loads neither from the repo nor through its tsx");
}

async function bundle() {
  const esbuild = loadEsbuild();
  const out = await esbuild.build({
    stdin: { contents: entry(), resolveDir: REPO, loader: "tsx" },
    bundle: true, write: false, format: "iife", jsx: "automatic", logLevel: "silent",
    define: { "import.meta.env": "{}", "import.meta.url": '"http://git-panel-rows.case/"', "process.env.NODE_ENV": '"production"' },
    loader: { ".css": "empty", ".mp3": "empty", ".svg": "empty", ".png": "empty", ".wav": "empty" },
    plugins: [{
      name: "git-panel-rows",
      setup(b) {
        b.onResolve({ filter: /^@\// }, (a) => {
          const p = path.join(REPO, "src", a.path.slice(2));
          for (const s of ["", ".ts", ".tsx", ".js", "/index.ts", "/index.tsx", "/index.js"]) {
            if (fs.existsSync(p + s) && fs.statSync(p + s).isFile()) return { path: p + s };
          }
          return null;
        });
        b.onResolve({ filter: /^react(\/jsx-(dev-)?runtime)?$|^react-dom(\/.*)?$/ }, (a) => ({ path: a.path, namespace: "rx" }));
        b.onResolve({ filter: /^(react-i18next|i18next)$/ }, (a) => ({ path: a.path, namespace: "i18n" }));
        b.onLoad({ filter: /.*/, namespace: "rx" }, (a) => ({
          contents: /jsx/.test(a.path) ? JSX_SHIM : a.path.startsWith("react-dom") ? "module.exports=window.ReactDOM" : "module.exports=window.React",
          loader: "js",
        }));
        b.onLoad({ filter: /.*/, namespace: "i18n" }, () => ({ contents: I18N, loader: "js" }));
      },
    }],
  });
  return out.outputFiles[0].text;
}

/** The components as one script and the repo's stylesheet built through Vite: { js, css }, or { fail } when the components would not build. */
export async function prepare(t) {
  let js;
  try {
    js = await bundle();
  } catch (error) {
    if (error instanceof CannotRun) throw error;
    return { fail: "the git panel would not build — " + firstLine(error) };
  }
  const built = await buildStylesheet(t, path.join(REPO, "src", "index.css"));
  if (!built.vite) throw new CannotRun("no Vite 8 or later in node_modules/vite");
  if (built.status !== 0 || !built.css) throw new CannotRun("Vite " + built.vite.version + " did not build src/index.css (exit " + built.status + "): " + (built.printed.trim().split("\n").slice(-1)[0] || "").slice(0, 160));
  return { js, css: built.css };
}

const harness = (data) =>
  "<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><link rel='stylesheet' href='/app.css'></head>" +
  "<body><div id='root'></div><script src='/react.js'></script><script src='/react-dom.js'></script><script src='/panel.js'></script><script>" +
  "window.__d=" + JSON.stringify(data).replace(/</g, "\\u003c") + ";" +
  "try{var R=React,G=window.__G,d=window.__d,el;" +
  "if(d.kind==='changes'){el=R.createElement(G.ChangesReadOnlyView,{status:d.status,commits:[],upstream:{kind:'tracked',ahead:0,remoteBranch:'origin/main',lastPushedAt:null},isMobile:d.isMobile,diffFor:function(){return Promise.resolve(d.diff)},onFileOpen:function(){}})}" +
  "else{el=R.createElement('div',{className:'border border-border'},R.createElement(G.CommitHistoryItem,{commit:d.commit,isExpanded:true,diff:d.diff,isMobile:d.isMobile,onToggle:function(){}}))}" +
  "ReactDOM.createRoot(document.getElementById('root')).render(el);window.__ready=true}catch(e){window.__failed=String(e&&e.message||e)}" +
  "</script></body></html>";

/** Runs in the page: the problems found for the names asked, as strings. */
const SCAN = (arg) => {
  const root = document.getElementById("root");
  const vw = document.documentElement.clientWidth;
  const out = [];
  const inRow = (n) => !!n.parentElement.closest("button[aria-expanded]");
  const desc = (el) => el.tagName.toLowerCase() + (typeof el.className === "string" && el.className.trim() ? "." + el.className.trim().split(/\s+/)[0] : "");
  let scopeRoot = root;
  if (arg.scope === "commit") {
    const label = Array.from(root.querySelectorAll("p")).find((p) => p.textContent.trim().toLowerCase() === "changed files");
    if (!label) return ["the Changed Files list is not drawn"];
    scopeRoot = label.parentElement;
  }
  const nodes = [];
  const walker = document.createTreeWalker(scopeRoot, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode()); ) nodes.push(n);
  for (const item of arg.names) {
    let mine = nodes.filter((n) => n.data.includes(item.name));
    if (arg.scope === "row") mine = mine.filter(inRow);
    else if (arg.scope === "header") mine = mine.filter((n) => !inRow(n));
    if (!mine.length) {
      out.push("'" + item.name + "' is not drawn in the " + arg.scope);
      continue;
    }
    for (const n of mine) {
      const i = n.data.indexOf(item.name);
      const range = document.createRange();
      range.setStart(n, i);
      range.setEnd(n, i + item.name.length);
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
      if (!rects.length) {
        out.push("'" + item.name + "' has no box");
        continue;
      }
      const bad = [];
      const farRight = Math.round(Math.max(...rects.map((r) => r.right)));
      if (rects.some((r) => r.left < -1 || r.right > vw + 1)) bad.push("runs past the screen edge (" + farRight + " > " + vw + ")");
      for (let el = n.parentElement; el && el !== document.body; el = el.parentElement) {
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") {
          bad.push("is inside a hidden " + desc(el));
          break;
        }
        const b = el.getBoundingClientRect();
        if (cs.overflowX !== "visible") {
          const left = b.left + el.clientLeft;
          const right = left + el.clientWidth;
          if (rects.some((r) => r.left < left - 1 || r.right > right + 1)) bad.push("is cut by " + desc(el) + " (the name ends at " + farRight + ", the clip at " + Math.round(right) + ")");
          else if (arg.desktop && el.scrollWidth > el.clientWidth + 1) bad.push(desc(el) + " clips its own content at desktop width");
        }
        if (cs.overflowY === "hidden" || cs.overflowY === "clip") {
          const top = b.top + el.clientTop;
          const bottom = top + el.clientHeight;
          if (rects.some((r) => r.top < top - 1 || r.bottom > bottom + 1)) bad.push("is cut below by " + desc(el));
        }
      }
      if (bad.length) out.push("'" + item.name + "' " + Array.from(new Set(bad)).join("; "));
      if (item.untracked && arg.scope === "row" && !arg.desktop) {
        const button = n.parentElement.closest("button[aria-expanded]");
        const lowest = Math.max(...rects.map((r) => r.bottom));
        const leaves = Array.from(button.querySelectorAll("*")).filter((el) => el.children.length === 0 && el.textContent.trim());
        const note = leaves.find((el) => /never committed/i.test(el.textContent));
        if (note && getComputedStyle(note).display !== "none" && getComputedStyle(note).visibility !== "hidden") {
          const nb = note.getBoundingClientRect();
          if (nb.width > 0 && nb.top < lowest - 1) out.push("'" + item.name + "': the note '" + note.textContent.trim() + "' sits beside the path (its top " + Math.round(nb.top) + " is above the path's last line bottom " + Math.round(lowest) + ")");
        }
      }
      if (item.untracked && arg.scope === "row" && !bad.length) {
        const button = n.parentElement.closest("button[aria-expanded]");
        const mark = Array.from(button.querySelectorAll("*")).find((el) => el.children.length === 0 && el.textContent.trim() === "?");
        if (!mark) out.push("'" + item.name + "': the '?' badge of a new file is gone");
      }
    }
  }
  return Array.from(new Set(out));
};

/**
 * Draw one view at one size and judge it: kind 'changes' or 'commit', data its props, steps run on the page after it draws
 * (a click), then SCAN for each scan the case asks. Returns { fail } or { problems: [{ scope, text }] }.
 */
export async function draw(page, assets, size, data, steps, scans) {
  const errors = [];
  const onError = (error) => errors.push(String(error.message).slice(0, 200));
  let serve = null;
  page.on("pageerror", onError);
  try {
    await page.setViewportSize(size);
    const body = { ...data, isMobile: size.width < 768 };
    await page.route("**/*", (serve = (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN) return route.abort();
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: harness(body) });
      if (url.pathname === "/panel.js") return route.fulfill({ contentType: "application/javascript", body: assets.js });
      if (url.pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: assets.css });
      const served = { "/react.js": "react/umd/react.production.min.js", "/react-dom.js": "react-dom/umd/react-dom.production.min.js" }[url.pathname];
      return served ? route.fulfill({ contentType: "application/javascript", body: fs.readFileSync(reactFile(served)) }) : route.fulfill({ status: 404, body: "" });
    }));
    await page.goto(ORIGIN + "/");
    const state = await page
      .waitForFunction(() => (window.__failed ? "failed" : window.__ready === true && document.querySelector("#root *") ? "ready" : false), null, { timeout: WAIT_MS })
      .then((h) => h.jsonValue(), () => "timeout");
    const failed = await page.evaluate(() => window.__failed || null);
    if (failed) return { fail: "the panel threw — " + failed };
    if (state !== "ready") return { fail: "the panel did not draw (" + (errors[0] || "no page error") + ")" };
    await page.waitForTimeout(150);
    for (const step of steps || []) await step(page);
    await page.waitForTimeout(250);
    const problems = [];
    for (const arg of scans) for (const text of await page.evaluate(SCAN, { ...arg, desktop: size.width >= 768 })) problems.push({ scope: arg.scope, text });
    return { problems };
  } finally {
    if (serve) await page.unroute("**/*", serve);
    page.off("pageerror", onError);
  }
}

/** Fold per-size problems into one BROKEN line: 'place: text (sizes)'. */
export function fold(found) {
  return Array.from(found).map(([line, sizes]) => (sizes.length === SIZES.length ? line : line + " (" + sizes.join(",") + ")")).join("; ");
}
