// task_board_filter.mjs — the task board's filter, cards, detail modal and sorter built from disk with the repo's esbuild (through
// tsx when the root has none) and drawn with React 18.3.1's UMD build on a fresh page of the checks browser under a made-up
// origin, once per size. The hook (hooks/useTaskBoardState.ts) feeds TaskFiltersPanel and TaskBoardContent exactly as TaskBoard
// wires them; TaskDetailModal draws over a stand-in task-master context and api. Words come from the real en/tasks.json through a
// stand-in react-i18next; css and assets are emptied. Nothing is written.
//
//   const page = await openPage(t);
//   const run = await openBoard(page, tasks, size);   // { fail } or { read, press, closeList, modal, sorted, errors }
//
// read(): { statuses, priorities } the option labels of the two filter lists, { columns } what the kanban grid drew, and
// { shown } the cards drawn ({ title, priority, badge }). press(which, label) opens a filter list and picks the option with that
// label. modal(taskId) opens TaskDetailModal for the task and returns the words of its Priority field. sorted(field, order)
// returns the ids sortTasks gives.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { CannotRun } from "./case.mjs";
import { REPO, SIZES, missingReact, openPage, sizeName } from "./task_list_content.mjs";

export { REPO, SIZES, missingReact, openPage, sizeName };
export const DIR = "src/modules/task-master";
export const HOOK = DIR + "/hooks/useTaskBoardState.ts";
export const CARD = DIR + "/TaskCard.tsx";
export const KANBAN = DIR + "/utils/taskKanban.ts";
export const SORTING = DIR + "/utils/taskSorting.ts";
export const MODAL = DIR + "/modals/TaskDetailModal.tsx";
export const PANEL = DIR + "/TaskFiltersPanel.tsx";
export const CONTENT = DIR + "/TaskBoardContent.tsx";

const ORIGIN = "http://task-board-filter.case";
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

const abs = (rel) => path.join(REPO, rel);
const entry = () =>
  "import TaskFiltersPanel from '" + abs(PANEL) + "';\n" +
  "import TaskBoardContent from '" + abs(CONTENT) + "';\n" +
  "import TaskDetailModal from '" + abs(MODAL) + "';\n" +
  "import { useTaskBoardState } from '" + abs(HOOK) + "';\n" +
  "import { sortTasks } from '" + abs(SORTING) + "';\n" +
  "import { t } from 'react-i18next';\n" +
  "window.__B = { TaskFiltersPanel, TaskBoardContent, TaskDetailModal, useTaskBoardState, sortTasks, t };\n";

function loadEsbuild() {
  for (const load of [() => req("esbuild"), () => createRequire(req.resolve("tsx"))("esbuild")]) {
    try {
      return load();
    } catch {}
  }
  throw new CannotRun("esbuild loads neither from the repo nor through its tsx");
}

/** The pieces as one classic script that leaves window.__B; or throws (a build error is the case's finding). */
export async function build() {
  const esbuild = loadEsbuild();
  const words = JSON.parse(fs.readFileSync(path.join(REPO, "src/modules/i18n/locales/en/tasks.json"), "utf8"));
  const i18n =
    "var D=" + JSON.stringify(words) + ";" +
    "function t(k,o,d){var v=String(k).split('.').reduce(function(a,p){return a==null?a:a[p]},D);" +
    "if(typeof v!=='string')return typeof o==='string'?o:typeof d==='string'?d:String(k);return v.replace(/\\{\\{(\\w+)\\}\\}/g,function(m,n){return o&&o[n]!=null?o[n]:m})}" +
    "module.exports={t:t,useTranslation:function(){return{t:t}}}";
  const context = "module.exports={useTaskMaster:function(){return{currentProject:null,refreshTasks:function(){return Promise.resolve()}}}}";
  const api = "var f=function(){return Promise.reject(new Error('no api in this case'))};var x=new Proxy(f,{get:function(){return x}});module.exports={api:x}";
  const out = await esbuild.build({
    stdin: { contents: entry(), resolveDir: REPO, loader: "tsx" },
    bundle: true, write: false, format: "iife", jsx: "automatic", logLevel: "silent",
    define: { "import.meta.env": "{}", "import.meta.hot": "undefined", "import.meta.url": '"http://task-board-filter.case/"' },
    loader: { ".css": "empty", ".mp3": "empty", ".svg": "empty", ".png": "empty", ".wav": "empty" },
    plugins: [{
      name: "board",
      setup(b) {
        b.onResolve({ filter: /^@\// }, (a) => {
          const p = path.join(REPO, "src", a.path.slice(2));
          if (/^@\/modules\/task-master\/context\/TaskMasterContext$/.test(a.path)) return { path: "ctx", namespace: "stub" };
          if (a.path === "@/shared/api") return { path: "api", namespace: "stub" };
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
        b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: a.path === "ctx" ? context : api, loader: "js" }));
      },
    }],
  });
  return out.outputFiles[0].text;
}

const harness = (tasks) =>
  "<!doctype html><html><head><meta charset='utf-8'></head><body><div id='root'></div>" +
  "<script src='/react.js'></script><script src='/react-dom.js'></script><script src='/board.js'></script><script>" +
  "window.__tasks=" + JSON.stringify(tasks).replace(/</g, "\\u003c") + ";" +
  "try{var B=window.__B,h=React.createElement,ts=window.__tasks;" +
  "function App(){var s=B.useTaskBoardState({tasks:ts}),o=React.useState(null),open=o[0];window.__setOpen=o[1];" +
  "return h('div',null,h(B.TaskFiltersPanel,{showFilters:true,statusFilter:s.statusFilter,onStatusFilterChange:s.setStatusFilter," +
  "priorityFilter:s.priorityFilter,onPriorityFilterChange:s.setPriorityFilter,sortField:s.sortField,sortOrder:s.sortOrder," +
  "onSortConfigChange:function(f,d){s.setSortField(f);s.setSortOrder(d)},statuses:s.statuses,priorities:s.priorities," +
  "filteredTaskCount:s.filteredTasks.length,totalTaskCount:ts.length,onClearFilters:s.clearFilters})," +
  "h(B.TaskBoardContent,{viewMode:'kanban',filteredTaskCount:s.filteredTasks.length,kanbanColumns:s.kanbanColumns," +
  "filteredTasks:s.filteredTasks,showParentTasks:false,onTaskClick:function(){}})," +
  "h(B.TaskDetailModal,{task:open,isOpen:open!==null,onClose:function(){window.__setOpen(null)}}))}" +
  "ReactDOM.createRoot(document.getElementById('root')).render(h(App));" +
  "window.__sort=function(f,d){return B.sortTasks(ts,f,d).map(function(x){return x.id})};" +
  "window.__ready=true}catch(e){window.__failed=String(e&&e.message||e)}" +
  "</script></body></html>";

/** What the board drew; runs in the page. */
const READ = () => {
  const text = (el) => (el ? el.textContent.trim() : "");
  const leaves = (x) => Array.from(x.querySelectorAll("*")).filter((el) => el.children.length === 0 && el.textContent.trim());
  const grid = document.querySelector("#root div.grid.gap-5");
  const columns = grid
    ? Array.from(grid.children).map((col) => {
        const head = leaves(col.firstElementChild).map((l) => l.textContent.trim());
        const cards = Array.from(col.querySelectorAll("h3")).map((h) => {
          const card = h.parentElement;
          const words = leaves(card).map((l) => l.textContent.trim());
          return { title: h.textContent.trim(), priority: text(card.querySelector("span.ml-auto")), badge: words[words.length - 1] || "" };
        });
        return { heading: head[0] || "", cards };
      })
    : [];
  return { columns, shown: columns.flatMap((c) => c.cards), count: text(document.querySelector("#root .text-muted-foreground")) };
};

/** The option labels of the filter list named by its accessible name; opens it and leaves it open. */
const OPTIONS = (name) => {
  const trigger = document.querySelector('button[aria-label="' + name + '"]');
  if (!trigger) return null;
  if (trigger.getAttribute("aria-expanded") !== "true") trigger.click();
  return null;
};

/** Build once, draw the board for tasks at size; { fail } or the handles above. */
export async function openBoard(page, tasks, size) {
  let code;
  try {
    code = await build();
  } catch (error) {
    if (error instanceof CannotRun) throw error;
    return { fail: "the board would not build — " + firstLine(error) };
  }
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error.message).slice(0, 200)));
  await page.setViewportSize(size);
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) return route.abort();
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: harness(tasks) });
    if (url.pathname === "/board.js") return route.fulfill({ contentType: "application/javascript", body: code });
    const served = { "/react.js": "react/umd/react.production.min.js", "/react-dom.js": "react-dom/umd/react-dom.production.min.js" }[url.pathname];
    return served ? route.fulfill({ contentType: "application/javascript", body: fs.readFileSync(reactFile(served)) }) : route.fulfill({ status: 404, body: "" });
  });
  await page.goto(ORIGIN + "/");
  const state = await page
    .waitForFunction(() => (window.__failed ? "failed" : window.__ready === true && document.querySelector("#root button") ? "ready" : false), null, { timeout: WAIT_MS })
    .then((h) => h.jsonValue(), () => "timeout");
  const failed = await page.evaluate(() => window.__failed || null);
  if (failed) return { fail: "the board threw — " + failed };
  if (state !== "ready") return { fail: "the board did not draw (" + (errors[0] || "no page error") + ")" };
  await page.waitForTimeout(150);

  const labels = async (name) => {
    await page.evaluate(OPTIONS, name);
    await page.waitForSelector('[role="listbox"][aria-label="' + name + '"]', { timeout: 3000 }).catch(() => null);
    const got = await page.$$eval('[role="listbox"][aria-label="' + name + '"] [role="option"]', (rows) => rows.map((r) => r.textContent.trim()));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(100);
    return got;
  };
  return {
    errors,
    sorted: (field, order) => page.evaluate(([f, d]) => window.__sort(f, d), [field, order]),
    read: async () => ({ ...(await page.evaluate(READ)), statuses: await labels("Status"), priorities: await labels("Priority") }),
    /** Open the filter list called name and pick the row reading label; false when there is no such row. */
    press: async (name, label) => {
      await page.evaluate(OPTIONS, name);
      await page.waitForSelector('[role="listbox"][aria-label="' + name + '"]', { timeout: 3000 }).catch(() => null);
      const row = page.locator('[role="listbox"][aria-label="' + name + '"] [role="option"]', { hasText: new RegExp("^" + label + "$") });
      if ((await row.count()) === 0) {
        await page.keyboard.press("Escape");
        return false;
      }
      await row.first().click();
      await page.waitForTimeout(150);
      return true;
    },
    reset: async () => {
      await page.locator("#root button", { hasText: "Clear the filters" }).click();
      await page.waitForTimeout(150);
    },
    /** The words of the Priority field of the detail modal for the task with this id; null when the modal did not draw. */
    modal: async (id) => {
      await page.evaluate((x) => window.__setOpen(window.__tasks.find((task) => task.id === x)), id);
      await page.waitForSelector('[role="dialog"]', { timeout: 3000 }).catch(() => null);
      const words = await page.evaluate(() => {
        const dialog = document.querySelector('[role="dialog"]');
        if (!dialog) return null;
        const label = Array.from(dialog.querySelectorAll("*")).find((el) => el.children.length === 0 && el.textContent.trim() === "Priority");
        const field = label && label.parentElement;
        return field ? Array.from(field.querySelectorAll("span")).map((s) => s.textContent.trim()).filter((s) => s && s !== "Priority").join("|") : "";
      });
      await page.evaluate(() => window.__setOpen(null));
      await page.waitForTimeout(150);
      return words;
    },
  };
}
