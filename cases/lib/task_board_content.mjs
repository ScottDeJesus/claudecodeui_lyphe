// task_board_content.mjs — the task board (src/modules/task-master/TaskBoardContent.tsx over buildKanbanColumns in
// utils/taskKanban.ts and sortTasks in utils/taskSorting.ts) built from disk with the repo's esbuild (through tsx when the root has
// none) and drawn with React 18.3.1's UMD build on a fresh page of the checks browser under a made-up origin, once per size.
// Words come from the real en/tasks.json through a stand-in react-i18next; css and assets are emptied. Nothing is written.
//
//   const page = await openPage(t);
//   const drawn = await drawBoard(page, tasks, size);  // { cols, drawn, sorted, errors } or { fail }
//
// cols: what buildKanbanColumns returned ({ id, title, status, ids }). drawn: what the board drew, per column
// ({ heading, count, cards: [{ title, badge }] }). sorted: the ids sortTasks(tasks, 'status', 'asc') gives.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { CannotRun } from "./case.mjs";
import { REPO, SIZES, missingReact, openPage, sizeName } from "./task_list_content.mjs";

export { REPO, SIZES, missingReact, openPage, sizeName };
export const DIR = "src/modules/task-master";
export const KANBAN = DIR + "/utils/taskKanban.ts";
export const CONTENT = DIR + "/TaskBoardContent.tsx";
export const SORTING = DIR + "/utils/taskSorting.ts";

const ORIGIN = "http://task-board-content.case";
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

const entry = () =>
  "import TaskBoardContent from '" + path.join(REPO, CONTENT) + "';\n" +
  "import { buildKanbanColumns } from '" + path.join(REPO, KANBAN) + "';\n" +
  "import { sortTasks } from '" + path.join(REPO, SORTING) + "';\n" +
  "import { t } from 'react-i18next';\n" +
  "window.__B = { TaskBoardContent, buildKanbanColumns, sortTasks, t };\n";

function loadEsbuild() {
  for (const load of [() => req("esbuild"), () => createRequire(req.resolve("tsx"))("esbuild")]) {
    try {
      return load();
    } catch {}
  }
  throw new CannotRun("esbuild loads neither from the repo nor through its tsx");
}

/** The board and its helpers as one classic script that leaves window.__B; or throws (a build error is the case's finding). */
export async function build() {
  const esbuild = loadEsbuild();
  const words = JSON.parse(fs.readFileSync(path.join(REPO, "src/modules/i18n/locales/en/tasks.json"), "utf8"));
  const i18n =
    "var D=" + JSON.stringify(words) + ";" +
    "function t(k,o){var v=String(k).split('.').reduce(function(a,p){return a==null?a:a[p]},D);" +
    "if(typeof v!=='string')return String(k);return v.replace(/\\{\\{(\\w+)\\}\\}/g,function(m,n){return o&&o[n]!=null?o[n]:m})}" +
    "module.exports={t:t,useTranslation:function(){return{t:t}}}";
  const out = await esbuild.build({
    stdin: { contents: entry(), resolveDir: REPO, loader: "tsx" },
    bundle: true, write: false, format: "iife", jsx: "automatic", logLevel: "silent",
    define: { "import.meta.env": "{}", "import.meta.url": '"http://task-board-content.case/"' },
    loader: { ".css": "empty", ".mp3": "empty", ".svg": "empty", ".png": "empty", ".wav": "empty" },
    plugins: [{
      name: "board",
      setup(b) {
        b.onResolve({ filter: /^@\// }, (a) => {
          const p = path.join(REPO, "src", a.path.slice(2));
          for (const s of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
            if (fs.existsSync(p + s) && fs.statSync(p + s).isFile()) return { path: p + s };
          }
          return null;
        });
        b.onResolve({ filter: /^react(\/jsx-(dev-)?runtime)?$|^react-dom$/ }, (a) => ({ path: a.path, namespace: "rx" }));
        b.onResolve({ filter: /^react-i18next$/ }, (a) => ({ path: a.path, namespace: "i18n" }));
        b.onLoad({ filter: /.*/, namespace: "rx" }, (a) => ({
          contents: /jsx/.test(a.path) ? JSX_SHIM : a.path === "react-dom" ? "module.exports=window.ReactDOM" : "module.exports=window.React",
          loader: "js",
        }));
        b.onLoad({ filter: /.*/, namespace: "i18n" }, () => ({ contents: i18n, loader: "js" }));
      },
    }],
  });
  return out.outputFiles[0].text;
}

const harness = (tasks) =>
  "<!doctype html><html><head><meta charset='utf-8'></head><body><div id='root'></div>" +
  "<script src='/react.js'></script><script src='/react-dom.js'></script><script src='/board.js'></script><script>" +
  "window.__tasks=" + JSON.stringify(tasks).replace(/</g, "\\u003c") + ";" +
  "try{var B=window.__B,ts=window.__tasks;" +
  "var cols=B.buildKanbanColumns(ts,B.t);" +
  "window.__cols=cols.map(function(c){return{id:c.id,title:c.title,status:c.status,ids:c.tasks.map(function(x){return String(x.id)})}});" +
  "window.__sorted=B.sortTasks(ts,'status','asc').map(function(x){return String(x.id)});" +
  "ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(B.TaskBoardContent,{viewMode:'kanban',filteredTaskCount:ts.length,kanbanColumns:cols,filteredTasks:ts,showParentTasks:false,onTaskClick:function(){}}));" +
  "window.__ready=true}catch(e){window.__failed=String(e&&e.message||e)}" +
  "</script></body></html>";

/** What the board drew, per column of its grid; runs in the page. */
const READ = () => {
  const grid = document.querySelector("#root div.grid");
  if (!grid) return [];
  const leaves = (x) => Array.from(x.querySelectorAll("*")).filter((el) => el.children.length === 0 && el.textContent.trim());
  return Array.from(grid.children).map((col) => {
    const head = leaves(col.firstElementChild).map((l) => l.textContent.trim());
    const cards = Array.from(col.querySelectorAll("h3")).map((h) => {
      let card = h.parentElement;
      const words = leaves(card).map((l) => l.textContent.trim());
      return { title: h.textContent.trim(), badge: words[words.length - 1] || "" };
    });
    return { heading: head[0] || "", count: head[1] || "", cards };
  });
};

/** Build once, draw the board for tasks at size; { cols, drawn, sorted, errors } or { fail }. */
export async function drawBoard(page, tasks, size) {
  let code;
  try {
    code = await build();
  } catch (error) {
    if (error instanceof CannotRun) throw error;
    return { fail: "the board would not build — " + firstLine(error) };
  }
  const errors = [];
  const onError = (error) => errors.push(String(error.message).slice(0, 200));
  let serve = null;
  page.on("pageerror", onError);
  try {
    await page.setViewportSize(size);
    await page.route("**/*", (serve = (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN) return route.abort();
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: harness(tasks) });
      if (url.pathname === "/board.js") return route.fulfill({ contentType: "application/javascript", body: code });
      const served = { "/react.js": "react/umd/react.production.min.js", "/react-dom.js": "react-dom/umd/react-dom.production.min.js" }[url.pathname];
      return served ? route.fulfill({ contentType: "application/javascript", body: fs.readFileSync(reactFile(served)) }) : route.fulfill({ status: 404, body: "" });
    }));
    await page.goto(ORIGIN + "/");
    const state = await page
      .waitForFunction(() => (window.__failed ? "failed" : window.__ready === true && document.querySelectorAll("#root h3").length >= 0 && document.querySelector("#root div") ? "ready" : false), null, { timeout: WAIT_MS })
      .then((h) => h.jsonValue(), () => "timeout");
    const failed = await page.evaluate(() => window.__failed || null);
    if (failed) return { fail: "buildKanbanColumns or the board threw — " + failed };
    if (state !== "ready") return { fail: "the board did not draw (" + (errors[0] || "no page error") + ")" };
    await page.waitForTimeout(150);
    const [cols, drawn, sorted] = await Promise.all([page.evaluate(() => window.__cols), page.evaluate(READ), page.evaluate(() => window.__sorted)]);
    return { cols, drawn, sorted, errors };
  } finally {
    if (serve) await page.unroute("**/*", serve);
    page.off("pageerror", onError);
  }
}
