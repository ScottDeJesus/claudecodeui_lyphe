// cut_marks_rig.mjs — the places a long text is cut: HoopList's row title (the bug List's, and the fleet list's through CerberusInstrument),
// DrawerAttachments' chip name (.ast-file-name in verve/astrolabe.css) and ContextCard's loss account, built from disk with the repo's esbuild
// and drawn with React 18.3.1's UMD build and the repo's own stylesheet (lib/stylesheet_build.mjs) on a fresh page of the checks browser under a
// made-up origin, at 1440x900 and 390x844. Nothing is written; no network (every request outside the origin is refused).
//
//   const assets = await prepare(t);                       // { js, css } or { fail }
//   const page = await openPage(t);
//   const out = await read(page, assets, size, mode, tweak?)  // { cuts: [{place, text, by}], seen: {place: n} } or { fail }; tweak is a function run in the page before the reading (to show what a fixed place reads)
//
// mode "marked": a cut text counts as cut unless it, or an ancestor, carries data-cut="intended" (web-walk's cutoff rule on a phone).
// mode "whole": any clip over the text counts, a mark or a title does not make it whole.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { CannotRun } from "./case.mjs";
import { REPO, SIZES, missingReact, openPage, sizeName } from "./task_list_content.mjs";
import { appStylesheet } from "./stylesheet_build.mjs";
export { REPO, SIZES, missingReact, openPage, sizeName };

export const PLACES = {
  bug: "src/shared/ui/HoopList.tsx (the row title of the bug List)",
  fleet: "src/modules/cerberus/CerberusInstrument.tsx (the fleet list's row title, drawn by HoopList)",
  chip: "src/modules/kanban/card-drawer/DrawerAttachments.tsx + src/shared/ui/verve/astrolabe.css (.ast-file-name, the attachment chip's name)",
  context: "src/modules/affected-areas/ContextCard.tsx (the loss account's two-line clamp)",
};
export const TOKEN = "Quillon";
const ORIGIN = "http://cut-marks-rig.case";
const WAIT_MS = 20000;
const req = createRequire(path.join(REPO, "package.json"));
const firstLine = (error) => String(error?.message ?? error).split("\n")[0].slice(0, 300);

const JSX_SHIM =
  "var R=window.React;" +
  "function p(q,k){q=Object.assign({},q);if(k!==undefined)q.key=k;return q}" +
  "function jsx(t,q,k){return R.createElement(t,p(q,k))}" +
  "function jsxs(t,q,k){q=p(q,k);var c=q.children;delete q.children;return R.createElement.apply(null,[t,q].concat(c))}" +
  "module.exports={jsx:jsx,jsxs:jsxs,jsxDEV:jsx,Fragment:R.Fragment}";
const I18N =
  "function t(k,o){return typeof o==='string'?o:(o&&o.defaultValue)||String(k)}" +
  "var inst={t:t,language:'en',use:function(){return inst},init:function(){return inst},on:function(){},off:function(){}};" +
  "module.exports={t:t,default:inst,useTranslation:function(){return{t:t,i18n:inst}},Trans:function(p){return p.children||null}," +
  "initReactI18next:{type:'3rdParty',init:function(){}},I18nextProvider:function(p){return p.children},withTranslation:function(){return function(c){return c}}}";

const entry = () => {
  const at = (rel) => JSON.stringify(path.join(REPO, rel));
  return "import { HoopList } from " + at("src/shared/ui/HoopList.tsx") + ";\n" +
    "import { CerberusInstrument } from " + at("src/modules/cerberus/CerberusInstrument.tsx") + ";\n" +
    "import { ContextCard } from " + at("src/modules/affected-areas/ContextCard.tsx") + ";\n" +
    "import { DrawerAttachments } from " + at("src/modules/kanban/card-drawer/DrawerAttachments.tsx") + ";\n" +
    "import { ToastProvider } from " + at("src/shared/context/ToastContext.tsx") + ";\n" +
    "window.__G = { HoopList, CerberusInstrument, ContextCard, DrawerAttachments, ToastProvider };\n";
};

function loadEsbuild() {
  for (const load of [() => req("esbuild"), () => createRequire(req.resolve("tsx"))("esbuild")]) {
    try { return load(); } catch {}
  }
  throw new CannotRun("esbuild loads neither from the repo nor through its tsx");
}

async function bundle() {
  const esbuild = loadEsbuild();
  const out = await esbuild.build({
    stdin: { contents: entry(), resolveDir: REPO, loader: "tsx" },
    bundle: true, write: false, format: "iife", jsx: "automatic", logLevel: "silent",
    define: { "import.meta.env": "{}", "import.meta.url": '"http://cut-marks-rig.case/"', "process.env.NODE_ENV": '"production"' },
    loader: { ".css": "empty", ".mp3": "empty", ".svg": "empty", ".png": "empty", ".wav": "empty" },
    plugins: [{
      name: "cut-marks-rig",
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

/** The components as one script and the repo's stylesheet through Vite: { js, css }, or { fail } when the components would not build. */
export async function prepare(t) {
  let js;
  try { js = await bundle(); } catch (error) {
    if (error instanceof CannotRun) throw error;
    return { fail: "the components would not build — " + firstLine(error) };
  }
  return { js, css: await appStylesheet(t) };
}

const LONG = (what) => TOKEN + " " + what + " of a very long free-form title that goes on and on past any row width so the clamp has something to cut and a finger must read it whole in the Opening";
const NAME = (n) => TOKEN + "-before-job-carrier-desktop-light-" + n + "-with-a-long-tail-that-tells-two-near-identical-files-apart.png";

const harness = (arg) =>
  "<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><link rel='stylesheet' href='/app.css'></head>" +
  "<body class='bg-background text-foreground'><div id='root'></div><script src='/react.js'></script><script src='/react-dom.js'></script><script src='/rig.js'></script><script>" +
  "window.__a=" + JSON.stringify(arg).replace(/</g, "\\u003c") + ";" +
  "try{var R=React,G=window.__G,a=window.__a,h=R.createElement;" +
  "var slots=function(w){return [0,1].map(function(i){return {id:'s'+i,group:'g',groupName:'Group',title:a.long('title '+(i+1)),words:'working',state:'working',edge:0.5,beads:[]}})};" +
  "var box=function(place,w,kids){return h('section',{'data-place':place,style:{width:w,maxWidth:'100%',height:place==='fleet'?600:undefined,position:'relative'}},kids)};" +
  "var w=Math.min(a.width,420);" +
  "var detail={id:'c1',attachments:[0,1,2].map(function(i){return {id:'a'+i,cardId:'c1',filename:a.name(i+1),mime:i===0?'image/png':'application/pdf',size:123456,createdAt:'2026-12-16T00:00:00Z'}})};" +
  "var writes=new Proxy({},{get:function(){return function(){return Promise.resolve({})}}});" +
  "var ctx={packetHash:'x',builtAt:'2026-12-16T00:00:00Z',lossType:'water',lossAccount:a.long('loss account')+' '+a.long('loss account again')+' '+a.long('and once more'),statedCause:'pipe',waterCategory:1,waterClass:2,dateOfLoss:'2026-11-01',daysLossToTour:3,yearBuilt:1990,carrier:'Carrier',sources:['docusketch']};" +
  "var el=h(G.ToastProvider,null,h('div',{style:{padding:8,display:'flex',flexDirection:'column',gap:16}}," +
  "box('bug',w,h(G.HoopList,{slots:slots(),label:'The board',current:null,onOpen:function(){},core:h('div',{style:{height:40}}),reading:null,room:360}))," +
  "box('fleet',w,h(G.CerberusInstrument,{hoopRef:{current:null},slots:slots(),doing:{kind:'quiet'},measure:null,held:false,current:null,view:'list'}))," +
  "box('chip',Math.min(a.width,460),h(G.DrawerAttachments,{detail:detail,writes:writes}))," +
  "box('context',Math.min(a.width,460),h(G.ContextCard,{context:ctx,linked:true}))));" +
  "ReactDOM.createRoot(document.getElementById('root')).render(el);window.__ready=true}catch(e){window.__failed=String(e&&e.message||e)}" +
  "</script></body></html>";

// Runs in the page: every leaf holding the token, judged per place.
const SCAN = (arg) => {
  const out = { cuts: [], seen: {} };
  const clips = (cs) => [/^(hidden|clip)$/.test(cs.overflowX), /^(hidden|clip)$/.test(cs.overflowY)];
  for (const root of document.querySelectorAll("[data-place]")) {
    const place = root.getAttribute("data-place");
    out.seen[place] = 0;
    const leaves = [...root.querySelectorAll("*")].filter((e) => !e.children.length && (e.textContent || "").includes(arg.token));
    for (const e of leaves) {
      const r = document.createRange();
      r.selectNodeContents(e);
      const rects = [...r.getClientRects()].filter((q) => q.width > 0 && q.height > 0);
      if (!rects.length) continue;
      out.seen[place] += 1;
      const box = { left: Math.min(...rects.map((q) => q.left)), right: Math.max(...rects.map((q) => q.right)), top: Math.min(...rects.map((q) => q.top)), bottom: Math.max(...rects.map((q) => q.bottom)) };
      let worst = 0;
      for (let a = e; a && a !== document.body; a = a.parentElement) {
        const [cx, cy] = clips(getComputedStyle(a));
        if (!cx && !cy) continue;
        const b = a.getBoundingClientRect();
        const left = b.left + a.clientLeft, top = b.top + a.clientTop;
        const right = left + a.clientWidth, bottom = top + a.clientHeight;
        if (cx) worst = Math.max(worst, box.right - right, left - box.left);
        if (cy) worst = Math.max(worst, box.bottom - bottom, top - box.top);
      }
      if (worst <= 1) continue;
      if (arg.mode === "marked" && e.closest('[data-cut="intended"]')) continue;
      out.cuts.push({ place, text: e.textContent.trim().slice(0, 40), by: Math.round(worst), marked: !!e.closest('[data-cut="intended"]') });
    }
  }
  return out;
};

/** Draw the four places at one size and read them: { cuts, seen } or { fail }. */
export async function read(page, assets, size, mode, tweak = null) {
  const errors = [];
  const onError = (error) => errors.push(String(error.message).slice(0, 200));
  page.on("pageerror", onError);
  let serve = null;
  try {
    await page.setViewportSize(size);
    const arg = { width: size.width, long: null, name: null };
    const html = harness(arg).replace("window.__a=", "window.__a=").replace("var R=React,G", "var R=React,G");
    const withFns = html.replace("try{var R=React,G=window.__G,a=window.__a,h=R.createElement;",
      "try{var R=React,G=window.__G,a=window.__a,h=R.createElement;a.long=function(w){return " + JSON.stringify(LONG("@@")).replace("@@", "'+w+'").replace(/^"|"$/g, "'") + "};a.name=function(n){return " + JSON.stringify(NAME("@@")).replace("@@", "'+n+'").replace(/^"|"$/g, "'") + "};");
    await page.route("**/*", (serve = (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN) return route.abort();
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: withFns });
      if (url.pathname === "/rig.js") return route.fulfill({ contentType: "application/javascript", body: assets.js });
      if (url.pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: assets.css });
      const served = { "/react.js": "react/umd/react.production.min.js", "/react-dom.js": "react-dom/umd/react-dom.production.min.js" }[url.pathname];
      return served ? route.fulfill({ contentType: "application/javascript", body: fs.readFileSync(path.join(REPO, "node_modules", served)) }) : route.fulfill({ status: 404, body: "" });
    }));
    await page.goto(ORIGIN + "/");
    const state = await page.waitForFunction(() => (window.__failed ? "failed" : window.__ready === true && document.querySelector("#root *") ? "ready" : false), null, { timeout: WAIT_MS }).then((h) => h.jsonValue(), () => "timeout");
    const failed = await page.evaluate(() => window.__failed || null);
    if (failed) return { fail: "the places threw — " + failed };
    if (state !== "ready") return { fail: "the places did not draw (" + (errors[0] || "no page error") + ")" };
    await page.waitForTimeout(900);
    if (tweak) { await page.evaluate(tweak); await page.waitForTimeout(300); }
    return await page.evaluate(SCAN, { token: TOKEN, mode });
  } finally {
    if (serve) await page.unroute("**/*", serve);
    page.off("pageerror", onError);
  }
}
