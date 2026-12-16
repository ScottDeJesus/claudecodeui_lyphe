// banner_press.mjs — the Banner kit and every place that hands it an action press, built from disk with the repo's esbuild and drawn
// with React 18.3.1's UMD build and the repo's own Tailwind stylesheet (lib/stylesheet_build.mjs) on a fresh page of the checks
// browser under a made-up origin, at 1440x900 (a mouse) and 390x844 (a phone: isMobile and hasTouch, so the pointer is coarse).
// The real strings of src/modules/i18n/locales/en/common.json answer t(). Nothing is written outside the case's scratch.
//
//   const r = await drawAll(t);   // { fail } or { sizes: [{ name, width, scns: [{ id, file, wide, m }] }] }
//
// m is the page's measure of one scenario: { fail } when it would not draw, else { sentenceW, innerW, lines, stripH, presses: [{ name, w, h,
// catchW, catchH, below }] }. catchW/catchH are what a finger can hit: the run of points around the press centre where
// elementFromPoint answers the press, so a catch drawn by a pseudo-element counts and a 36 px box with no catch does not.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { CannotRun } from "./case.mjs";
import { REPO, SIZES, missingReact, sizeName } from "./task_list_content.mjs";
import { buildStylesheet } from "./stylesheet_build.mjs";
export { REPO, SIZES, missingReact, sizeName };

const ORIGIN = "http://banner-press.case";
const WAIT_MS = 20000;
const req = createRequire(path.join(REPO, "package.json"));
const firstLine = (error) => String(error?.message ?? error).split("\n")[0].slice(0, 300);
const reactFile = (name) => path.join(REPO, "node_modules", name);
export const SENTENCE = "A run is already going. It commits and pushes every repository in the checkpoint, so there is only ever one — read that conversation before starting another.";

/** The places that draw a Banner with a press: the file each lives in, whether it is a wide strip at desktop, and which presses are judged. */
export const SCENARIOS = [
  { id: "banner", short: "Banner.tsx+feedback.css", file: "src/shared/ui/Banner.tsx and src/shared/ui/verve/feedback.css (the kit's Banner with an outline sm action)", wide: true, layout: true, presses: "banner" },
  { id: "refusal", short: "StartRefusalBanner.tsx", file: "src/modules/git-panel/StartRefusalBanner.tsx (the refused-press strip)", wide: true, layout: true, presses: "banner" },
  { id: "idle", short: "GitDelegationCard.tsx idle", file: "src/modules/git-panel/GitDelegationCard.tsx (the idle card's refusal strip)", wide: true, layout: true, presses: "banner" },
  { id: "failed", short: "GitDelegationCard.tsx failed", file: "src/modules/git-panel/GitDelegationCard.tsx (the failed run's Read the conversation and Dismiss)", wide: true, layout: false, presses: "Read the conversation|Dismiss" },
  { id: "lane", short: "LaneTrouble.tsx", file: "src/modules/affected-areas/LaneTrouble.tsx (the lane trouble's Try again)", wide: false, layout: true, presses: "banner" },
  { id: "pano", short: "PanoSphere.tsx", file: "src/modules/affected-areas/PanoSphere.tsx (the photo trouble's Try again)", wide: false, layout: true, presses: "banner" },
  { id: "companion", short: "CompanionPanel.tsx", file: "src/modules/companion/CompanionPanel.tsx (the failed read's Try again)", wide: false, layout: true, presses: "banner" },
  { id: "bare", short: "buttonVariants.ts", file: "src/shared/ui/buttonVariants.ts (a bare size sm Button)", wide: false, layout: false, presses: "Plain press" },
];

const JSX_SHIM =
  "var R=window.React;" +
  "function p(q,k){q=Object.assign({},q);if(k!==undefined)q.key=k;return q}" +
  "function jsx(t,q,k){return R.createElement(t,p(q,k))}" +
  "function jsxs(t,q,k){q=p(q,k);var c=q.children;delete q.children;return R.createElement.apply(null,[t,q].concat(c))}" +
  "module.exports={jsx:jsx,jsxs:jsxs,jsxDEV:jsx,Fragment:R.Fragment}";

function i18nShim() {
  const res = JSON.parse(fs.readFileSync(path.join(REPO, "src/modules/i18n/locales/en/common.json"), "utf8"));
  return (
    "var RES=" + JSON.stringify(res) + ";" +
    "function dig(o,k){var a=k.split('.');for(var i=0;i<a.length;i++){if(o==null||typeof o!=='object')return undefined;o=o[a[i]]}return o}" +
    "function look(k,ctx){var a=k.split('.');var last=a.pop();var par=a.length?dig(RES,a.join('.')):RES;" +
    "if(par&&typeof par==='object'){if(ctx!=null&&typeof par[last+'_'+ctx]==='string')return par[last+'_'+ctx];if(typeof par[last]==='string')return par[last]}return undefined}" +
    "function t(k,o){o=(o&&typeof o==='object')?o:{};var s=look(k,o.context);if(s===undefined)s=typeof o.defaultValue==='string'?o.defaultValue:String(k);" +
    "return s.replace(/\\{\\{\\s*(\\w+)\\s*\\}\\}/g,function(m,n){return o[n]!=null?String(o[n]):m})}" +
    "var base={t:t,language:'en',resolvedLanguage:'en',isInitialized:true};" +
    "var inst=new Proxy(base,{get:function(o,k){return k in o?o[k]:function(){return inst}}});" +
    "module.exports={__esModule:true,t:t,default:inst,useTranslation:function(){return{t:t,i18n:inst}},Trans:function(p){return p.children||null}," +
    "initReactI18next:{type:'3rdParty',init:function(){}},I18nextProvider:function(p){return p.children},withTranslation:function(){return function(c){return c}}}"
  );
}

const entry = () =>
  "import { Banner, Button } from '@/shared/ui';\n" +
  "import StartRefusalBanner from '@/modules/git-panel/StartRefusalBanner';\n" +
  "import GitDelegationCard from '@/modules/git-panel/GitDelegationCard';\n" +
  "import { LaneTrouble } from '@/modules/affected-areas/LaneTrouble';\n" +
  "import { PanoSphere } from '@/modules/affected-areas/PanoSphere';\n" +
  "import { CompanionPanelView } from '@/modules/companion/CompanionPanel';\n" +
  "import { ToastProvider } from '@/shared/context/ToastContext';\n" +
  "window.__G = { ToastProvider, Banner, Button, StartRefusalBanner, GitDelegationCard, LaneTrouble, PanoSphere, CompanionPanelView };\n";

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
    define: { "import.meta.glob": "window.__noGlob", "import.meta.env": "{}", "import.meta.url": '"http://banner-press.case/"', "process.env.NODE_ENV": '"production"' },
    loader: { ".css": "empty", ".mp3": "empty", ".svg": "empty", ".png": "empty", ".wav": "empty", ".jpg": "empty", ".webp": "empty" },
    plugins: [{
      name: "banner-press",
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
  "<body class='bg-background text-foreground'><div id='root'></div><script src='/react.js'></script><script src='/react-dom.js'></script><script src='/panel.js'></script><script>" +
  "try{var R=React,G=window.__G,d=window.__d,S=d.sentence,noop=function(){},aNoop=function(){return Promise.resolve()};" +
  "class EB extends R.Component{constructor(p){super(p);this.state={e:null}}static getDerivedStateFromError(e){return{e:String(e&&e.message||e)}}render(){return this.state.e?R.createElement('div',{'data-drawfail':this.state.e}):this.props.children}}" +
  "var up={kind:'no-commits'};" +
  "var finished={phase:'finished',projectId:'p',sessionId:'s1',startedAt:1,finishedAt:2,outcome:'not-pushed',reason:'credentials',commits:[],commitCount:null,ahead:null,aheadWhenStarted:null};" +
  "var card=function(state){return R.createElement(G.GitDelegationCard,{state:state,status:null,upstream:up,onStart:noop,onDismiss:noop,onOpenConversation:noop})};" +
  "var scn={" +
  "banner:function(){return R.createElement(G.Banner,{tone:'warn',action:R.createElement(G.Button,{variant:'outline',size:'sm',onClick:noop},'Read the conversation')},R.createElement('p',{className:'text-sm'},S))}," +
  "refusal:function(){return R.createElement(G.StartRefusalBanner,{message:S,sessionId:'s1',onOpenConversation:noop})}," +
  "idle:function(){return card({phase:'idle',startError:S,blockedBySessionId:'s1'})}," +
  "failed:function(){return card(finished)}," +
  "lane:function(){return R.createElement(G.LaneTrouble,{trouble:'unreachable',subject:'tours',onRetry:noop})}," +
  "pano:function(){return R.createElement(G.PanoSphere,{panoId:'p',views:[{sha256:'a'}],photos:{a:null},room:'Kitchen',panoRoom:'kitchen',layer:'all',selectedRegionId:null,enlarged:false,codebook:null,reading:false,onLayer:noop,onSelectRegion:noop,look:{yaw:0,pitch:0,fov:90},onLook:noop,onFullscreen:noop,onMarkOn:noop,onRetryPhotos:noop})}," +
  "companion:function(){return R.createElement(G.ToastProvider,null,R.createElement(G.CompanionPanelView,{picture:null,readFailure:S,onReread:noop,open:true,targetWorking:false,presence:{state:'idle',label:'Idle'},onClose:noop,onSendText:aNoop,onModelChange:aNoop,onLiveChange:aNoop,onInterrupt:aNoop,onClear:aNoop,onEditDraft:aNoop,onSendDraft:aNoop,onClearDraft:aNoop,onDismissNote:aNoop}))}," +
  "bare:function(){return R.createElement(G.Button,{variant:'outline',size:'sm',onClick:noop},'Plain press')}" +
  "};" +
  "d.scenarios.forEach(function(s){var box=document.createElement('section');box.setAttribute('data-scn',s.id);box.style.cssText='position:relative;margin:0 auto 24px;width:'+s.width+'px;'+(s.id==='companion'?'height:'+s.height+'px;':'');document.getElementById('root').appendChild(box);ReactDOM.createRoot(box).render(R.createElement(EB,null,scn[s.id]()))});" +
  "window.__ready=true}catch(e){window.__failed=String(e&&e.message||e)}" +
  "</script></body></html>";

/** Runs in the page: what one scenario measured. */
const MEASURE = (arg) => {
  const c = document.querySelector('[data-scn="' + arg.id + '"]');
  if (!c) return { fail: "is not drawn" };
  const bad = c.querySelector("[data-drawfail]");
  if (bad) return { fail: "would not draw — " + bad.getAttribute("data-drawfail").slice(0, 160) };
  const banner = c.querySelector('.vv-banner[data-tone="warn"]') || c.querySelector(".vv-banner");
  const out = { presses: [] };
  let node = null;
  if (banner) {
    const walker = document.createTreeWalker(banner, NodeFilter.SHOW_TEXT);
    for (let n; (n = walker.nextNode()); ) {
      if (!n.data.trim() || n.parentElement.closest('button,[aria-hidden="true"]')) continue;
      node = n;
      break;
    }
  }
  if (arg.layout && (!banner || !node)) return { fail: "drew no banner with a sentence" };
  const words = node ? node.parentElement : null;
  if (banner && words) {
    const cs = getComputedStyle(banner);
    out.innerW = Math.round(banner.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
    out.sentenceW = Math.round(words.getBoundingClientRect().width);
    out.stripH = Math.round(banner.getBoundingClientRect().height);
    const range = document.createRange();
    range.selectNodeContents(node);
    out.lines = new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top))).size;
  }
  const re = new RegExp(arg.presses);
  const buttons = arg.presses === "banner"
    ? (banner ? Array.from(banner.querySelectorAll("button:not(.vv-banner__close)")) : [])
    : Array.from(c.querySelectorAll("button")).filter((b) => re.test(b.textContent));
  for (const b of buttons) {
    b.scrollIntoView({ block: "center" });
    const r = b.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const hit = (x, y) => {
      const el = document.elementFromPoint(x, y);
      return !!el && b.contains(el);
    };
    let up = cy, down = cy;
    for (let y = cy; y >= cy - 60 && hit(cx, y); y -= 0.5) up = y;
    for (let y = cy; y <= cy + 60 && hit(cx, y); y += 0.5) down = y;
    let left = cx, right = cx;
    const reach = r.width / 2 + 30;
    for (let x = cx; x >= cx - reach && hit(x, cy); x -= 0.5) left = x;
    for (let x = cx; x <= cx + reach && hit(x, cy); x += 0.5) right = x;
    out.presses.push({
      name: (b.getAttribute("aria-label") || b.textContent).trim().slice(0, 40),
      w: Math.round(r.width), h: Math.round(r.height),
      catchW: Math.round(right - left + 0.5), catchH: Math.round(down - up + 0.5),
      below: words ? r.top >= words.getBoundingClientRect().bottom - 1 : null,
    });
  }
  return out;
};

/** The components as one script and the repo's stylesheet built through Vite: { js, css }, or { fail }. */
export async function prepare(t) {
  let js;
  try {
    js = await bundle();
  } catch (error) {
    if (error instanceof CannotRun) throw error;
    const first = error?.errors?.[0];
    return { fail: "the banner callers would not build — " + (first ? first.text + (first.location ? " (" + first.location.file + ":" + first.location.line + ")" : "") : firstLine(error)) };
  }
  const built = await buildStylesheet(t, path.join(REPO, "src", "index.css"));
  if (!built.vite) throw new CannotRun("no Vite 8 or later in node_modules/vite");
  if (built.status !== 0 || !built.css) throw new CannotRun("Vite " + built.vite.version + " did not build src/index.css (exit " + built.status + "): " + (built.printed.trim().split("\n").slice(-1)[0] || "").slice(0, 160));
  return { js, css: built.css };
}

async function drawSize(browser, assets, size) {
  const phone = size.width < 768;
  const context = await browser.newContext({ viewport: size, isMobile: phone, hasTouch: phone });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error.message).slice(0, 200)));
  try {
    const scenarios = SCENARIOS.map((s) => ({ id: s.id, width: phone ? (s.id === "companion" ? size.width : 324) : s.wide ? 1302 : s.id === "companion" ? 1000 : 460, height: 700 }));
    const data = { sentence: SENTENCE, scenarios };
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN) return route.abort();
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: HARNESS.replace("<script src='/react.js'>", "<script>window.__noGlob=function(){return {}};window.__d=" + JSON.stringify(data).replace(/</g, "\\u003c") + "</script><script src='/react.js'>") });
      if (url.pathname === "/panel.js") return route.fulfill({ contentType: "application/javascript", body: assets.js });
      if (url.pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: assets.css });
      const served = { "/react.js": "react/umd/react.production.min.js", "/react-dom.js": "react-dom/umd/react-dom.production.min.js" }[url.pathname];
      return served ? route.fulfill({ contentType: "application/javascript", body: fs.readFileSync(reactFile(served)) }) : route.fulfill({ status: 404, body: "" });
    });
    await page.goto(ORIGIN + "/");
    const state = await page
      .waitForFunction(() => (window.__failed ? "failed" : window.__ready === true ? "ready" : false), null, { timeout: WAIT_MS })
      .then((h) => h.jsonValue(), () => "timeout");
    const failed = await page.evaluate(() => window.__failed || null);
    if (failed) return { fail: "the page threw — " + failed + (errors[0] ? " (page error: " + errors[0] + ")" : "") };
    if (state !== "ready") return { fail: "the page did not draw (" + (errors[0] || "no page error") + ")" };
    await page.waitForTimeout(600);
    const scns = [];
    for (const s of SCENARIOS) scns.push({ ...s, m: await page.evaluate(MEASURE, { id: s.id, layout: s.layout, presses: s.presses }) });
    return { name: sizeName(size), width: size.width, scns, errors };
  } finally {
    await context.close();
  }
}

/** Draw every scenario at both sizes: { fail } or { sizes }. */
export async function drawAll(t) {
  const gone = missingReact(false);
  if (gone) throw new CannotRun("React 18's UMD build is not at " + gone);
  let chromium;
  try {
    ({ chromium } = req("playwright"));
  } catch (error) {
    throw new CannotRun("the repo's playwright would not load — " + firstLine(error));
  }
  const assets = await prepare(t);
  if (assets.fail) return { fail: assets.fail };
  const browser = await chromium.launch();
  t.defer(() => browser.close());
  const sizes = [];
  for (const size of SIZES) {
    const r = await drawSize(browser, assets, size);
    if (r.fail) return { fail: r.fail };
    sizes.push(r);
  }
  return { sizes };
}