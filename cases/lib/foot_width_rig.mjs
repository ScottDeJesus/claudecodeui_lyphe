// foot_width_rig.mjs — the Bugs foot (BugFoot) and the R&D foot (RndFoot) built from disk with the repo's esbuild and drawn with React 18.3.1's UMD
// build and the repo's own stylesheet (lib/stylesheet_build.mjs) on a fresh page of the checks browser under a made-up origin, at 1440x900 (a mouse)
// and 390x844 (a phone: isMobile and hasTouch, so the pointer is coarse and the finger: variant is on). Nothing is written; no network.
//
//   const r = await drawFeet(t);   // { fail } or { sizes: [{ width, feet: { <place>: { fail } | { tabs, button, page, docW } } }] }
//
// The measure reads each foot's [role=tab] boxes, each count pill (.vv-tabs__count), and the New bug plus (data-bug-new) when the foot draws it. A box
// is clipped by every ancestor whose overflow is not visible; a clipper that scrolls sideways (overflow-x auto/scroll with scrollWidth > clientWidth)
// makes what it hides reachable, any other clipper leaves it cut.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { CannotRun } from "./case.mjs";
import { REPO, SIZES, missingReact } from "./task_list_content.mjs";
import { appStylesheet } from "./stylesheet_build.mjs";
export { REPO, SIZES };

const ORIGIN = "http://foot-width.case";
const req = createRequire(path.join(REPO, "package.json"));
const firstLine = (error) => String(error?.message ?? error).split("\n")[0].slice(0, 300);

export const PLACES = {
  bug: "kanban/BugFoot.tsx board face",
  bugdash: "kanban/BugFoot.tsx Dashboard face",
  rnd: "rnd/RndFoot.tsx",
};

const JSX_SHIM =
  "var R=window.React;function p(q,k){q=Object.assign({},q);if(k!==undefined)q.key=k;return q}" +
  "function jsx(t,q,k){return R.createElement(t,p(q,k))}" +
  "function jsxs(t,q,k){q=p(q,k);var c=q.children;delete q.children;return R.createElement.apply(null,[t,q].concat(c))}" +
  "module.exports={jsx:jsx,jsxs:jsxs,jsxDEV:jsx,Fragment:R.Fragment}";

function i18nShim() {
  const res = [JSON.parse(fs.readFileSync(path.join(REPO, "src/modules/i18n/locales/en/common.json"), "utf8"))];
  return (
    "var RES=" + JSON.stringify(res) + ";" +
    "function dig(o,a){for(var i=0;i<a.length;i++){if(o==null||typeof o!=='object')return undefined;o=o[a[i]]}return o}" +
    "function look(k){var a=k.split('.');for(var i=0;i<RES.length;i++){var v=dig(RES[i],a);if(typeof v==='string')return v}return undefined}" +
    "function t(k,o){o=(o&&typeof o==='object')?o:{};var s;if(o.count!=null)s=look(k+(o.count===1?'_one':'_other'));if(s===undefined)s=look(k);if(s===undefined)s=typeof o.defaultValue==='string'?o.defaultValue:String(k);" +
    "return s.replace(/\\{\\{\\s*(\\w+)\\s*\\}\\}/g,function(m,n){return o[n]!=null?String(o[n]):m})}" +
    "var base={t:t,language:'en',resolvedLanguage:'en',isInitialized:true};" +
    "var inst=new Proxy(base,{get:function(o,k){return k in o?o[k]:function(){return inst}}});" +
    "module.exports={__esModule:true,t:t,default:inst,useTranslation:function(){return{t:t,i18n:inst}},Trans:function(p){return p.children||null}," +
    "initReactI18next:{type:'3rdParty',init:function(){}},I18nextProvider:function(p){return p.children}}"
  );
}

const ENTRY =
  "import { BugFoot } from '@/modules/kanban/BugFoot';\n" +
  "import { RndFoot } from '@/modules/rnd/RndFoot';\n" +
  "window.__G = { BugFoot, RndFoot };\n";

function loadEsbuild() {
  for (const load of [() => req("esbuild"), () => createRequire(req.resolve("tsx"))("esbuild")]) {
    try { return load(); } catch {}
  }
  throw new CannotRun("esbuild loads neither from the repo nor through its tsx");
}

async function bundle() {
  const esbuild = loadEsbuild();
  const out = await esbuild.build({
    stdin: { contents: ENTRY, resolveDir: REPO, loader: "tsx" },
    bundle: true, write: false, format: "iife", jsx: "automatic", logLevel: "silent",
    define: { "import.meta.glob": "window.__noGlob", "import.meta.env": "{}", "import.meta.hot": "undefined", "import.meta.url": '"' + ORIGIN + '/"', "process.env.NODE_ENV": '"production"' },
    loader: { ".css": "empty", ".mp3": "empty", ".svg": "empty", ".png": "empty", ".wav": "empty", ".jpg": "empty", ".webp": "empty" },
    plugins: [{
      name: "foot-width",
      setup(b) {
        b.onResolve({ filter: /\?(worker|url|raw|inline)/ }, (a) => ({ path: a.path, namespace: "vite-asset" }));
        b.onLoad({ filter: /.*/, namespace: "vite-asset" }, () => ({ contents: 'export default ""', loader: "js" }));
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
        b.onLoad({ filter: /.*/, namespace: "i18n" }, () => ({ contents: i18nShim(), loader: "js" }));
      },
    }],
  });
  return out.outputFiles[0].text;
}

const HARNESS =
  "<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><link rel='stylesheet' href='/app.css'></head>" +
  "<body class='bg-background text-foreground' style='margin:0'><div id='root' style='display:flex;flex-direction:column;gap:12px'></div><script src='/react.js'></script><script src='/react-dom.js'></script><script src='/feet.js'></script><script>" +
  "try{var R=React,G=window.__G,h=R.createElement,noop=function(){};" +
  "var foot=function(place,kid){return h('div',{key:place,'data-place':place},kid)};" +
  "var bug=function(face,btn){return h(G.BugFoot,{face:face,onFace:noop,openHigh:4,openProposals:12,openHighProposals:3,onNewBug:btn?noop:undefined,docked:h('span',null)})};" +
  "var el=h(R.Fragment,null,foot('bug',bug('board',true)),foot('bugdash',bug('dashboard',false)),foot('rnd',h(G.RndFoot,{face:'scout',onFace:noop,suggested:12,highSuggested:3})));" +
  "ReactDOM.createRoot(document.getElementById('root')).render(el);setTimeout(function(){window.__ready=true},50)}catch(e){window.__failed=String(e&&e.message||e)}" +
  "</script></body></html>";

// Runs in the page.
const MEASURE = () => {
  const vw = document.documentElement.clientWidth;
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  const area = (a) => Math.max(0, a.r - a.l) * Math.max(0, a.b - a.t);
  const meet = (a, b) => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) });
  const read = (e) => {
    let vis = box(e), scrolls = false;
    for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      const clipX = cs.overflowX !== "visible", clipY = cs.overflowY !== "visible";
      if (!clipX && !clipY) continue;
      const pb = box(p);
      vis = meet(vis, { l: clipX ? pb.l : -1e9, r: clipX ? pb.r : 1e9, t: clipY ? pb.t : -1e9, b: clipY ? pb.b : 1e9 });
      if (/^(auto|scroll)$/.test(cs.overflowX) && p.scrollWidth > p.clientWidth + 1) scrolls = true;
    }
    const raw = box(e);
    const offscreen = raw.l < -0.5 || raw.r > vw + 0.5;
    vis = meet(vis, { l: 0, t: -1e9, r: vw, b: 1e9 });
    const cut = area(raw) - area(vis) > 1;
    return { raw, vis, cut, scrolls, offscreen, text: (e.textContent || "").trim().slice(0, 30), w: Math.round(raw.r - raw.l), h: Math.round(raw.b - raw.t) };
  };
  const out = { docW: document.documentElement.scrollWidth, vw, feet: {} };
  for (const root of document.querySelectorAll("[data-place]")) {
    const place = root.getAttribute("data-place");
    const tabs = [...root.querySelectorAll("[role=tab]")].map(read);
    const counts = [...root.querySelectorAll(".vv-tabs__count")].map(read);
    const btn = root.querySelector("[data-bug-new]");
    const button = btn ? read(btn) : null;
    const overlaps = [];
    if (button) for (const tb of [...tabs, ...counts]) {
      const m = meet(button.raw, tb.vis);
      if (area(m) > 1) overlaps.push({ text: tb.text, w: Math.round(m.r - m.l), h: Math.round(m.b - m.t) });
    }
    out.feet[place] = { tabs: tabs.map(({ raw, vis, ...rest }) => rest), counts: counts.map(({ raw, vis, ...rest }) => rest), button: button && { off: button.offscreen, w: button.w, h: button.h }, overlaps, nTabs: tabs.length, nCounts: counts.length };
  }
  return out;
};

async function drawSize(browser, assets, size) {
  const phone = size.width < 768;
  const context = await browser.newContext({ viewport: size, isMobile: phone, hasTouch: phone });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error.message).slice(0, 200)));
  try {
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN) return route.abort();
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: HARNESS.replace("<script src='/react.js'>", "<script>window.__noGlob=function(){return {}}</script><script src='/react.js'>") });
      if (url.pathname === "/feet.js") return route.fulfill({ contentType: "application/javascript", body: assets.js });
      if (url.pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: assets.css });
      const served = { "/react.js": "react/umd/react.production.min.js", "/react-dom.js": "react-dom/umd/react-dom.production.min.js" }[url.pathname];
      return served ? route.fulfill({ contentType: "application/javascript", body: fs.readFileSync(path.join(REPO, "node_modules", served)) }) : route.fulfill({ status: 404, body: "" });
    });
    await page.goto(ORIGIN + "/");
    const state = await page.waitForFunction(() => (window.__failed ? "failed" : window.__ready === true ? "ready" : false), null, { timeout: 20000 }).then((h) => h.jsonValue(), () => "timeout");
    const failed = await page.evaluate(() => window.__failed || null);
    if (failed) return { fail: "the page threw — " + failed + (errors[0] ? " (page error: " + errors[0] + ")" : "") };
    if (state !== "ready") return { fail: "the page did not draw (" + (errors[0] || "no page error") + ")" };
    await page.waitForTimeout(300);
    return { width: size.width, m: await page.evaluate(MEASURE), errors };
  } finally {
    await context.close();
  }
}

/** Draw both feet at both sizes: { fail } or { sizes }. */
export async function drawFeet(t) {
  const gone = missingReact(false);
  if (gone) throw new CannotRun("React 18's UMD build is not at " + gone);
  let chromium;
  try { ({ chromium } = req("playwright")); } catch (error) { throw new CannotRun("the repo's playwright would not load — " + firstLine(error)); }
  let js;
  try { js = await bundle(); } catch (error) {
    if (error instanceof CannotRun) throw error;
    const first = error?.errors?.[0];
    return { fail: "the feet would not build — " + (first ? first.text + (first.location ? " (" + first.location.file + ":" + first.location.line + ")" : "") : firstLine(error)) };
  }
  const css = await appStylesheet(t);
  const browser = await chromium.launch();
  t.defer(() => browser.close());
  const sizes = [];
  for (const size of SIZES) {
    const r = await drawSize(browser, { js, css }, size);
    if (r.fail) return { fail: r.fail };
    sizes.push(r);
  }
  return { sizes };
}
