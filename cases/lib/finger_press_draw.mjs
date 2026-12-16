// finger_press_draw.mjs — a real component built from disk with the repo's esbuild and drawn with React 18.3.1's UMD build and the repo's own
// Tailwind stylesheet (lib/stylesheet_build.mjs) on a fresh page of the checks browser under a made-up origin, at 1440x900 (a mouse) and 390x844
// (a phone: isMobile and hasTouch, so the pointer is coarse and the finger: variant is on). Nothing is written outside the case's scratch.
//
//   const r = await drawPresses(t, "note" | "count");   // { fail } or { sizes: [{ width, m }] }
//
// m is { fail } when it would not draw, else { presses: [{ name, w, h, catchW, catchH }] }. catchW/catchH are what a finger can hit: the run of
// points through the press centre where elementFromPoint answers the press, so a catch drawn by a pseudo-element counts and a bare box does not.
// "note" draws AutopilotOffNote over a place strip with the master off; "count" draws ChatMessagesPane with more messages than it shows, whose
// children are stood in for by empty components so only the pane's own count line is drawn.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { CannotRun } from "./case.mjs";
import { REPO, SIZES, missingReact } from "./task_list_content.mjs";
import { buildStylesheet } from "./stylesheet_build.mjs";
export { REPO, SIZES };

const ORIGIN = "http://finger-press.case";
const req = createRequire(path.join(REPO, "package.json"));
const firstLine = (error) => String(error?.message ?? error).split("\n")[0].slice(0, 300);

const JSX_SHIM =
  "var R=window.React;function p(q,k){q=Object.assign({},q);if(k!==undefined)q.key=k;return q}" +
  "function jsx(t,q,k){return R.createElement(t,p(q,k))}" +
  "function jsxs(t,q,k){q=p(q,k);var c=q.children;delete q.children;return R.createElement.apply(null,[t,q].concat(c))}" +
  "module.exports={jsx:jsx,jsxs:jsxs,jsxDEV:jsx,Fragment:R.Fragment}";

function i18nShim() {
  const dir = path.join(REPO, "src/modules/i18n/locales/en");
  const res = [JSON.parse(fs.readFileSync(path.join(dir, "chat.json"), "utf8")), JSON.parse(fs.readFileSync(path.join(dir, "common.json"), "utf8"))];
  return (
    "var RES=" + JSON.stringify(res) + ";" +
    "function dig(o,a){for(var i=0;i<a.length;i++){if(o==null||typeof o!=='object')return undefined;o=o[a[i]]}return o}" +
    "function look(k){var a=k.split('.');for(var i=0;i<RES.length;i++){var v=dig(RES[i],a);if(typeof v==='string')return v}return undefined}" +
    "function t(k,o){o=(o&&typeof o==='object')?o:{};var s=look(k);if(s===undefined)s=typeof o.defaultValue==='string'?o.defaultValue:String(k);" +
    "return s.replace(/\\{\\{\\s*(\\w+)\\s*\\}\\}/g,function(m,n){return o[n]!=null?String(o[n]):m})}" +
    "var base={t:t,language:'en',resolvedLanguage:'en',isInitialized:true};" +
    "var inst=new Proxy(base,{get:function(o,k){return k in o?o[k]:function(){return inst}}});" +
    "module.exports={__esModule:true,t:t,default:inst,useTranslation:function(){return{t:t,i18n:inst}},Trans:function(p){return p.children||null}," +
    "initReactI18next:{type:'3rdParty',init:function(){}},I18nextProvider:function(p){return p.children}}"
  );
}

/** The modules the count line's pane draws its rows with: stood in for, so the pane's own markup is all that is drawn. */
const NULLS = ["modules/chat/transcript/WorkFold", "modules/chat/transcript/LazyMessageRow", "modules/chat/transcript/MessageComponent", "modules/chat/transcript/ProviderSelectionEmptyState", "modules/chat/transcript/ToolGroupContainer", "modules/chat/transcript/TypingIndicator", "modules/chat/transcript/LoadAllMessagesOverlay"];
const STUBS = {
  "modules/chat/transcript/transcriptPictures": "var R=window.React;module.exports={TranscriptPicturesContext:R.createContext(null),useTranscriptPictures:function(){return null}}",
  "modules/session-panel": "module.exports={SessionPanelMark:function(){return null},panelShownIdOf:function(){return null}}",
  "shared/hooks/useAutopilot": "module.exports={useAutopilot:function(){return{picture:window.__picture}}}",
};
for (const n of NULLS) STUBS[n] = "var N=function(){return null};module.exports=new Proxy(N,{get:function(o,k){return k==='__esModule'?undefined:N}})";

const entry = (which) =>
  which === "note" || which === "notebelow"
    ? "import { AutopilotOffNote } from '@/modules/project-workspace/AutopilotOffNote';\nimport { PlaceStripProvider } from '@/shared/context/PlaceStripContext';\nwindow.__G = { AutopilotOffNote, PlaceStripProvider };\n"
    : "import ChatMessagesPane from '@/modules/chat/transcript/ChatMessagesPane';\nwindow.__G = { ChatMessagesPane };\n";

function loadEsbuild() {
  for (const load of [() => req("esbuild"), () => createRequire(req.resolve("tsx"))("esbuild")]) {
    try {
      return load();
    } catch {}
  }
  throw new CannotRun("esbuild loads neither from the repo nor through its tsx");
}

async function bundle(which) {
  const esbuild = loadEsbuild();
  const stubOf = (p) => {
    const rel = path.relative(path.join(REPO, "src"), p).replace(/\\/g, "/").replace(/(\/index)?\.(tsx?|jsx?)$/, "");
    return STUBS[rel] !== undefined ? rel : null;
  };
  const out = await esbuild.build({
    stdin: { contents: entry(which), resolveDir: REPO, loader: "tsx" },
    bundle: true, write: false, format: "iife", jsx: "automatic", logLevel: "silent",
    define: { "import.meta.glob": "window.__noGlob", "import.meta.env": "{}", "import.meta.hot": "undefined", "import.meta.url": '"http://finger-press.case/"', "process.env.NODE_ENV": '"production"' },
    loader: { ".css": "empty", ".mp3": "empty", ".svg": "empty", ".png": "empty", ".wav": "empty", ".jpg": "empty", ".webp": "empty" },
    plugins: [{
      name: "finger-press",
      setup(b) {
        b.onResolve({ filter: /\?(worker|url|raw|inline)/ }, (a) => ({ path: a.path, namespace: "vite-asset" }));
        b.onLoad({ filter: /.*/, namespace: "vite-asset" }, () => ({ contents: 'export default ""', loader: "js" }));
        b.onResolve({ filter: /^@\// }, (a) => {
          const p = path.join(REPO, "src", a.path.slice(2));
          for (const s of ["", ".ts", ".tsx", ".js", "/index.ts", "/index.tsx", "/index.js"]) {
            if (fs.existsSync(p + s) && fs.statSync(p + s).isFile()) {
              const rel = stubOf(p + s);
              return rel ? { path: rel, namespace: "stub" } : { path: p + s };
            }
          }
          return null;
        });
        b.onResolve({ filter: /^react(\/jsx-(dev-)?runtime)?$|^react-dom(\/.*)?$/ }, (a) => ({ path: a.path, namespace: "rx" }));
        b.onResolve({ filter: /^(react-i18next|i18next)$/ }, (a) => ({ path: a.path, namespace: "i18n" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path], loader: "js" }));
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
  "<body class='bg-background text-foreground'><div id='root' style='display:flex;flex-direction:column;height:600px'></div><script src='/react.js'></script><script src='/react-dom.js'></script><script src='/panel.js'></script><script>" +
  "try{var R=React,G=window.__G,d=window.__d,noop=function(){};" +
  "class EB extends R.Component{constructor(p){super(p);this.state={e:null}}static getDerivedStateFromError(e){return{e:String(e&&e.message||e)}}render(){return this.state.e?R.createElement('div',{'data-drawfail':this.state.e}):this.props.children}}" +
  "var tree;" +
  "if(d.which==='note'||d.which==='notebelow'){window.__picture={master:false,routines:[{key:'bug-hunters',name:'Bug hunters',effective:false},{key:'bug-fixers',name:'Bug fixers',effective:false}]};" +
  "tree=R.createElement(G.PlaceStripProvider,{value:{group:'autopilot',face:'bugs',pick:noop,rndFace:'atwork',roadmapFace:'path',turnRoadmap:noop,inboxSection:'memory',insightsFace:'today'}},R.createElement(G.AutopilotOffNote,{face:'bugs'}));if(d.which==='notebelow')tree=R.createElement(R.Fragment,null,tree,R.createElement('div',{style:{position:'relative',height:'44px',flex:'none'}},R.createElement('button',{type:'button',style:{position:'relative',width:'100%',height:'44px'}},'Head press')))}" +
  "else{var msg={type:'user',content:'hello',timestamp:'2026-01-01T00:00:00Z'};" +
  "tree=R.createElement(G.ChatMessagesPane,{scrollContainerRef:R.createRef(),onWheel:noop,onTouchMove:noop,isLoadingSessionMessages:false,chatMessages:[msg,msg],selectedSession:null,currentSessionId:null,provider:'claude',setProvider:noop,textareaRef:R.createRef(),providerModels:{},setProviderModel:noop,providerModelCatalog:{},providerModelActions:{},providerModelsLoading:false,tasksEnabled:false,isTaskMasterInstalled:false,setInput:noop,isLoadingMoreMessages:false,hasMoreMessages:false,totalMessages:2,sessionMessagesCount:2,visibleMessageCount:1,visibleMessages:[],loadEarlierMessages:noop,loadAllMessages:noop,allMessagesLoaded:false,isLoadingAllMessages:false,loadAllJustFinished:false,showLoadAllOverlay:false,createDiff:noop,onFileOpen:noop,onShowSettings:noop,selectedProject:null,readToolPermissionState:null})}" +
  "ReactDOM.createRoot(document.getElementById('root')).render(R.createElement(EB,null,tree));" +
  "setTimeout(function(){window.__ready=true},300)}catch(e){window.__failed=String(e&&e.message||e)}" +
  "</script></body></html>";

/** Runs in the page: each press under the root, measured and hit-tested. */
const MEASURE = () => {
  const root = document.getElementById("root");
  const bad = root.querySelector("[data-drawfail]");
  if (bad) return { fail: "would not draw — " + bad.getAttribute("data-drawfail").slice(0, 160) };
  const out = { presses: [] };
  for (const b of Array.from(root.querySelectorAll("button"))) {
    b.scrollIntoView({ block: "center" });
    const r = b.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const hit = (x, y) => {
      const el = document.elementFromPoint(x, y);
      return !!el && b.contains(el);
    };
    let up = cy, down = cy, left = cx, right = cx;
    for (let y = cy; y >= cy - 60 && hit(cx, y); y -= 0.5) up = y;
    for (let y = cy; y <= cy + 60 && hit(cx, y); y += 0.5) down = y;
    for (let x = cx; x >= cx - r.width / 2 - 30 && hit(x, cy); x -= 0.5) left = x;
    for (let x = cx; x <= cx + r.width / 2 + 30 && hit(x, cy); x += 0.5) right = x;
    out.presses.push({ name: (b.getAttribute("aria-label") || b.textContent).trim().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height), catchW: Math.round(right - left + 0.5), catchH: Math.round(down - up + 0.5) });
  }
  return out;
};

async function drawSize(browser, assets, which, size) {
  const phone = size.width < 768;
  const context = await browser.newContext({ viewport: size, isMobile: phone, hasTouch: phone });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error.message).slice(0, 200)));
  try {
    const data = { which };
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN) return route.abort();
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: HARNESS.replace("<script src='/react.js'>", "<script>window.__noGlob=function(){return {}};window.__d=" + JSON.stringify(data) + "</script><script src='/react.js'>") });
      if (url.pathname === "/panel.js") return route.fulfill({ contentType: "application/javascript", body: assets.js });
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

/** Draw one component at both sizes: { fail } or { sizes }. */
export async function drawPresses(t, which) {
  const gone = missingReact(false);
  if (gone) throw new CannotRun("React 18's UMD build is not at " + gone);
  let chromium;
  try {
    ({ chromium } = req("playwright"));
  } catch (error) {
    throw new CannotRun("the repo's playwright would not load — " + firstLine(error));
  }
  let js;
  try {
    js = await bundle(which);
  } catch (error) {
    if (error instanceof CannotRun) throw error;
    const first = error?.errors?.[0];
    return { fail: "the component would not build — " + (first ? first.text + (first.location ? " (" + first.location.file + ":" + first.location.line + ")" : "") : firstLine(error)) };
  }
  const built = await buildStylesheet(t, path.join(REPO, "src", "index.css"));
  if (!built.vite) throw new CannotRun("no Vite 8 or later in node_modules/vite");
  if (built.status !== 0 || !built.css) throw new CannotRun("Vite " + built.vite.version + " did not build src/index.css (exit " + built.status + ")");
  const browser = await chromium.launch();
  t.defer(() => browser.close());
  const sizes = [];
  for (const size of SIZES) {
    const r = await drawSize(browser, { js, css: built.css }, which, size);
    if (r.fail) return { fail: r.fail };
    sizes.push(r);
  }
  return { sizes };
}

/** The verdict both cases share: { found: [lines naming the failing file] , judged } */
export function judge(r, rel, names, expectCount) {
  const found = [];
  let judged = 0;
  for (const s of r.sizes) {
    const m = s.m;
    if (m.fail) { found.push(rel + " at " + s.width + ": " + m.fail); continue; }
    if (m.presses.length !== expectCount) { found.push(rel + " at " + s.width + ": drew " + m.presses.length + " presses, not " + expectCount); continue; }
    for (const p of m.presses) {
      if (p.h >= 30) found.push(rel + " at " + s.width + ": '" + p.name + "' is drawn " + p.w + "x" + p.h + ", its look grew past 30 px tall");
      if (s.width < 768) {
        judged++;
        if (p.catchW < 43.5 || p.catchH < 43.5) found.push(rel + " at 390: '" + p.name + "' is " + p.w + "x" + p.h + " and can be hit over " + p.catchW + "x" + p.catchH + " px, under 44x44");
      }
    }
  }
  return { found, judged };
}
