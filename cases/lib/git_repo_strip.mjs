// git_repo_strip.mjs — the git tab's strip of repositories (src/modules/git-panel/GitRepositoriesPanel.tsx over the kit's Tabs) built from disk
// with the repo's esbuild (the per-repository GitPanel stubbed to nothing) and drawn with React 18.3.1's UMD build and the repo's own stylesheet
// (lib/stylesheet_build.mjs) on a fresh page of the checks browser under a made-up origin, one size per call. Nothing is written outside scratch.
//
//   const assets = await prepare(t); const page = await openPage(t);
//   const r = await withStrip(page, assets, size, async (page) => scan(page, size, { ... }));   // { fail } or { value }
//
// scan(page, { names, reach, own, selected, indicator, flat }) runs in the page and returns the problems as strings.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { CannotRun } from "./case.mjs";
import { REPO, SIZES, missingReact, openPage, sizeName } from "./task_list_content.mjs";
import { buildStylesheet } from "./stylesheet_build.mjs";
import { scratchDir } from "./scratch.mjs";
export { REPO, SIZES, missingReact, openPage, sizeName };

export const NAMES = ["shadow-connector", "shadow-connector-eis", "claudecodeui_lyphe", ".claude"];
export const PLACE_MOUNT = "src/modules/git-panel/GitRepositoriesPanel.tsx (the repository strip as mounted)";
export const PLACE_CSS = "src/shared/ui/verve/feedback.css (a repository tab's own box)";
export const PLACE_TABS = "src/shared/ui/Tabs.tsx (the strip's keys and underline)";

const ORIGIN = "http://git-repo-strip.case";
const req = createRequire(path.join(REPO, "package.json"));
const firstLine = (error) => String(error?.message ?? error).split("\n")[0].slice(0, 300);

const JSX_SHIM =
  "var R=window.React;function p(q,k){q=Object.assign({},q);if(k!==undefined)q.key=k;return q}" +
  "function jsx(t,q,k){return R.createElement(t,p(q,k))}" +
  "function jsxs(t,q,k){q=p(q,k);var c=q.children;delete q.children;return R.createElement.apply(null,[t,q].concat(c))}" +
  "module.exports={jsx:jsx,jsxs:jsxs,jsxDEV:jsx,Fragment:R.Fragment}";
const I18N =
  "function t(k,o){return typeof o==='string'?o:(o&&o.defaultValue)||String(k)}var inst={t:t,language:'en',use:function(){return inst},init:function(){return inst},on:function(){},off:function(){}};" +
  "module.exports={t:t,default:inst,useTranslation:function(){return{t:t,i18n:inst}},Trans:function(p){return p.children||null},initReactI18next:{type:'3rdParty',init:function(){}},I18nextProvider:function(p){return p.children},withTranslation:function(){return function(c){return c}}}";
const STUB = "var f=function(){return null};f.default=f;module.exports=f";

function loadEsbuild() {
  for (const load of [() => req("esbuild"), () => createRequire(req.resolve("tsx"))("esbuild")]) {
    try { return load(); } catch {}
  }
  throw new CannotRun("esbuild loads neither from the repo nor through its tsx");
}

async function bundle() {
  const esbuild = loadEsbuild();
  const entry = "import GitRepositoriesPanel from '" + path.join(REPO, "src/modules/git-panel/GitRepositoriesPanel.tsx") + "';\nwindow.__S = { GitRepositoriesPanel };\n";
  const out = await esbuild.build({
    stdin: { contents: entry, resolveDir: REPO, loader: "tsx" },
    bundle: true, write: false, format: "iife", jsx: "automatic", logLevel: "silent",
    define: { "import.meta.env": "{}", "import.meta.url": '"' + ORIGIN + '/"', "process.env.NODE_ENV": '"production"' },
    loader: { ".css": "empty", ".mp3": "empty", ".svg": "empty", ".png": "empty", ".wav": "empty" },
    plugins: [{
      name: "git-repo-strip",
      setup(b) {
        b.onResolve({ filter: /^@\/modules\/git-panel\/GitPanel$/ }, (a) => ({ path: a.path, namespace: "stub" }));
        b.onResolve({ filter: /^@\// }, (a) => {
          const p = path.join(REPO, "src", a.path.slice(2));
          for (const s of ["", ".ts", ".tsx", ".js", "/index.ts", "/index.tsx", "/index.js"]) {
            if (fs.existsSync(p + s) && fs.statSync(p + s).isFile()) return { path: p + s };
          }
          return null;
        });
        b.onResolve({ filter: /^react(\/jsx-(dev-)?runtime)?$|^react-dom(\/.*)?$/ }, (a) => ({ path: a.path, namespace: "rx" }));
        b.onResolve({ filter: /^(react-i18next|i18next)$/ }, (a) => ({ path: a.path, namespace: "i18n" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: STUB, loader: "js" }));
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

/** The panel as one script and the repo's stylesheet built through Vite: { js, css }, or { fail } when the panel would not build. */
export async function prepare(t) {
  let js;
  try { js = await bundle(); } catch (error) {
    if (error instanceof CannotRun) throw error;
    return { fail: "the repository strip would not build — " + firstLine(error) };
  }
  // What main.tsx and shared/ui/index.ts load, in their order: the tokens, index.css, then the kit's own paint files (the bundle drops CSS imports).
  const root = await scratchDir(t, "strip-css");
  const sheets = ["tokens", "controls", "feedback", "surfaces", "panels", "media", "spots", "data", "readings", "astrolabe"].map((n) => path.join(REPO, "src/shared/ui/verve", n + ".css"));
  const entryCss = path.join(root, "strip.css");
  fs.writeFileSync(entryCss, [sheets[0], path.join(REPO, "src/index.css"), ...sheets.slice(1)].map((p) => "@import " + JSON.stringify(p) + ";").join("\n") + "\n");
  const built = await buildStylesheet(t, entryCss);
  if (!built.vite) throw new CannotRun("no Vite 8 or later in node_modules/vite");
  if (built.status !== 0 || !built.css) throw new CannotRun("Vite " + built.vite.version + " did not build src/index.css (exit " + built.status + ")");
  return { js, css: built.css };
}

const repos = () => NAMES.map((n, i) => ({ fullPath: "/work/" + n, displayName: n, projectId: "p" + i, name: n }));
const harness = (isMobile) =>
  "<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><link rel='stylesheet' href='/app.css'></head>" +
  "<body><div id='root'></div><script src='/react.js'></script><script src='/react-dom.js'></script><script src='/panel.js'></script><script>try{" +
  "var S=window.__S,R=window.React;var d=" + JSON.stringify({ repos: repos(), isMobile }).replace(/</g, "\\u003c") + ";" +
  "ReactDOM.createRoot(document.getElementById('root')).render(R.createElement('div',{style:{height:'600px'}},R.createElement(S.GitRepositoriesPanel,{repositories:d.repos,isMobile:d.isMobile,onFileOpen:function(){}})));window.__ready=true}catch(e){window.__failed=String(e&&e.message||e)}" +
  "</script></body></html>";

/** Draw the strip at one size, then run fn(page): { fail } when it would not draw, else { value }. */
export async function withStrip(page, assets, size, fn) {
  const errors = [];
  const onError = (error) => errors.push(String(error.message).slice(0, 200));
  let serve = null;
  page.on("pageerror", onError);
  try {
    await page.setViewportSize(size);
    await page.route("**/*", (serve = (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN) return route.abort();
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: harness(size.width < 768) });
      if (url.pathname === "/panel.js") return route.fulfill({ contentType: "application/javascript", body: assets.js });
      if (url.pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: assets.css });
      const served = { "/react.js": "react/umd/react.production.min.js", "/react-dom.js": "react-dom/umd/react-dom.production.min.js" }[url.pathname];
      return served ? route.fulfill({ contentType: "application/javascript", body: fs.readFileSync(path.join(REPO, "node_modules", served)) }) : route.fulfill({ status: 404, body: "" });
    }));
    await page.goto(ORIGIN + "/");
    const state = await page
      .waitForFunction(() => (window.__failed ? "failed" : window.__ready === true && document.querySelector("[role=tab]") ? "ready" : false), null, { timeout: 15000 })
      .then((h) => h.jsonValue(), () => "timeout");
    const failed = await page.evaluate(() => window.__failed || null);
    if (failed) return { fail: "the strip threw — " + failed };
    if (state !== "ready") return { fail: "the strip did not draw (" + (errors[0] || "no page error") + ")" };
    await page.waitForTimeout(300);
    return { value: await fn(page) };
  } finally {
    if (serve) await page.unroute("**/*", serve);
    page.off("pageerror", onError);
  }
}

/** Runs in the page. own: judge only the tab's own box and size; reach: scroll each name into its scrollers first; selected: the name that must be chosen; flat: nothing may scroll. */
const SCAN = (arg) => {
  const vw = document.documentElement.clientWidth;
  const phone = vw < 768;
  const out = [];
  const desc = (el) => el.tagName.toLowerCase() + (typeof el.className === "string" && el.className.trim() ? "." + el.className.trim().split(/\s+/)[0] : "");
  const list = document.querySelector('[role="tablist"][aria-label="Repositories"]');
  if (!list) return ["the Repositories strip is not drawn"];
  const tabs = Array.from(list.querySelectorAll('[role="tab"]'));
  const rectsOf = (tab, name) => {
    const w = document.createTreeWalker(tab, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode()); ) {
      const i = n.data.indexOf(name);
      if (i < 0) continue;
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + name.length);
      return { node: n, rects: Array.from(r.getClientRects()).filter((x) => x.width > 0 && x.height > 0) };
    }
    return null;
  };
  const fmt = (n) => Math.round(n);
  if (arg.selected !== undefined) {
    const chosen = tabs.filter((t) => t.getAttribute("aria-selected") === "true");
    const stops = tabs.filter((t) => t.tabIndex === 0);
    if (chosen.length !== 1 || chosen[0].getAttribute("aria-label") !== arg.selected) out.push("the chosen tab is '" + chosen.map((t) => t.getAttribute("aria-label")).join(",") + "', not '" + arg.selected + "'");
    if (stops.length !== 1) out.push(stops.length + " tab stops on the strip, not 1");
  }
  if (document.documentElement.scrollWidth > vw + 1 && !arg.own) out.push("the page runs wider than the screen (" + document.documentElement.scrollWidth + " > " + vw + ")");
  for (const name of arg.names) {
    const tab = tabs.find((t) => t.getAttribute("aria-label") === name);
    if (!tab) { out.push("no tab named '" + name + "'"); continue; }
    if (tab.getAttribute("title") !== name) out.push("'" + name + "' lost its full name as title (" + tab.getAttribute("title") + ")");
    const h = tab.getBoundingClientRect().height;
    if (arg.own && phone && h < 43.5) out.push("'" + name + "' tab is " + fmt(h) + " px tall, under the 44 px a finger needs");
    let found = rectsOf(tab, name);
    if (!found || !found.rects.length) { out.push("'" + name + "' is not drawn whole in its tab"); continue; }
    if (arg.reach) {
      for (let el = tab.parentElement; el && el !== document.body; el = el.parentElement) {
        const ox = getComputedStyle(el).overflowX;
        if (ox !== "auto" && ox !== "scroll") continue;
        const b = el.getBoundingClientRect();
        const left = b.left + el.clientLeft;
        const right = left + el.clientWidth;
        const r = rectsOf(tab, name).rects;
        const l = Math.min(...r.map((x) => x.left));
        const rr = Math.max(...r.map((x) => x.right));
        if (l < left) el.scrollLeft -= left - l;
        else if (rr > right) el.scrollLeft += rr - right;
      }
      found = rectsOf(tab, name);
    }
    const rects = found.rects;
    const far = fmt(Math.max(...rects.map((r) => r.right)));
    const bad = [];
    if (!arg.own && rects.some((r) => r.left < -1 || r.right > vw + 1)) bad.push("runs past the screen edge (" + far + " > " + vw + ")");
    for (let el = found.node.parentElement; el && el !== document.body; el = el.parentElement) {
      if (arg.own && el !== tab) break;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") { bad.push("is inside a hidden " + desc(el)); break; }
      if (cs.overflowX !== "visible") {
        const b = el.getBoundingClientRect();
        const left = b.left + el.clientLeft;
        const right = left + el.clientWidth;
        if (rects.some((r) => r.left < left - 1 || r.right > right + 1)) bad.push("is cut by " + desc(el) + " (the name ends at " + far + ", the clip at " + fmt(right) + ", " + fmt(far - right) + " px cut" + (cs.textOverflow === "ellipsis" ? ", ellipsis" : "") + ")");
        else if (arg.flat && el.scrollWidth > el.clientWidth + 1) bad.push(desc(el) + " scrolls sideways at desktop width");
      } else if (arg.own && el === tab && rects.some((r) => r.right > el.getBoundingClientRect().right + 1)) bad.push("spills out of its own tab");
    }
    if (bad.length) out.push("'" + name + "' " + Array.from(new Set(bad)).join("; "));
  }
  if (arg.indicator) {
    const sel = tabs.find((t) => t.getAttribute("aria-selected") === "true");
    const ind = list.querySelector(".vv-tabs__indicator");
    if (!ind) out.push("no underline is drawn");
    else if (sel) {
      const a = ind.getBoundingClientRect();
      const b = sel.getBoundingClientRect();
      if (Math.abs(a.left - b.left) > 2 || Math.abs(a.width - b.width) > 2) out.push("the underline (" + fmt(a.left) + "+" + fmt(a.width) + ") is not under the chosen tab (" + fmt(b.left) + "+" + fmt(b.width) + ")");
    }
  }
  return Array.from(new Set(out));
};

export const scan = (page, arg) => page.evaluate(SCAN, arg);

/** Fold per-size problems into one BROKEN text: 'place: text (sizes)'. */
export function fold(place, found) {
  return Array.from(found).map(([line, sizes]) => place + ": " + line + (sizes.length === SIZES.length ? "" : " (" + sizes.join(",") + ")")).join("; ");
}
