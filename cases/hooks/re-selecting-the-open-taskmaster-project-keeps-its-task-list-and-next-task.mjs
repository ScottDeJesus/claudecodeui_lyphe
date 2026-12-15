// protects: src/modules/task-master/context/TaskMasterContext.tsx, src/modules/sidebar/hooks/useSidebarController.ts
// writes: none
//
// Re-selecting the TaskMaster project that is already selected must not touch its task data. The case transpiles
// TaskMasterContext.tsx with the repo's typescript into its scratch folder and runs TaskMasterProvider under node on
// a stand-in React (every render's context value logged), a stand-in api (tasks per projectId, every tasks read
// counted), auth and socket. It lifts handleProjectSelect's callback out of useSidebarController.ts, transpiles it
// and calls it with the provider's live setCurrentProject, as a tap on the open project in the sidebar does.
// Held: after A is loaded, re-selecting A (sidebar path, then a direct setCurrentProject) leaves A's two tasks and
// next task at every render; selecting B then shows B's tasks, never A's under B; selecting null clears them.
// TASKMASTER_CONTEXT_FILE / SIDEBAR_CONTROLLER_FILE read other copies. A BROKEN line names each place that fails.
// Nothing outside the scratch folder is written.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const PLACES = {
  context: "src/modules/task-master/context/TaskMasterContext.tsx",
  sidebar: "src/modules/sidebar/hooks/useSidebarController.ts",
};
const FILES = {
  context: process.env.TASKMASTER_CONTEXT_FILE || path.join(REPO, PLACES.context),
  sidebar: process.env.SIDEBAR_CONTROLLER_FILE || path.join(REPO, PLACES.sidebar),
};
const A = { projectId: "case-project-a", name: "case-a", displayName: "Case A", path: "/tmp/case-a", fullPath: "/tmp/case-a" };
const B = { projectId: "case-project-b", name: "case-b", displayName: "Case B", path: "/tmp/case-b", fullPath: "/tmp/case-b" };
const TASKS = {
  [A.projectId]: [{ id: "a1", status: "done", title: "A one" }, { id: "a2", status: "pending", title: "A two" }],
  [B.projectId]: [{ id: "b1", status: "pending", title: "B one" }],
};

const STUBS = {
  react: [
    "const R = () => globalThis.__caseReact;",
    "export const useState = (v) => R().useState(v);",
    "export const useRef = (v) => R().useRef(v);",
    "export const useCallback = (f, d) => R().useCallback(f, d);",
    "export const useMemo = (f, d) => R().useMemo(f, d);",
    "export const useEffect = (f, d) => R().useEffect(f, d);",
    "export const useLayoutEffect = (f, d) => R().useEffect(f, d);",
    "export const useContext = (c) => R().useContext(c);",
    "export default { useState, useRef, useCallback, useMemo, useEffect, useLayoutEffect, useContext };",
  ].join("\n"),
  "react/jsx-runtime": "export const jsx = (type, props) => ({ type, props });\nexport const jsxs = jsx;\nexport const Fragment = Symbol.for('case.fragment');",
  "@/shared/api": "export const api = globalThis.__caseApi;",
  "@/modules/auth": "const a = { user: { id: 1, username: 'case' }, token: 'case-token', isLoading: false };\nexport const useAuth = () => a;",
  "@/shared/context/stableContext": "export const createStableContext = (hot, name, def) => ({ Provider: 'Provider', name, def });",
  "@/shared/context/WebSocketContext": "const w = { subscribe: () => () => {} };\nexport const useWebSocket = () => w;",
  "@/shared/types": "export {};",
};

function makeReact() {
  const R = { hooks: [], i: 0, dirty: false, effects: [] };
  const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, k) => Object.is(x, b[k]));
  R.useState = (init) => {
    const i = R.i++;
    let s = R.hooks[i];
    if (!s) {
      s = { v: typeof init === "function" ? init() : init };
      s.set = (n) => { const v = typeof n === "function" ? n(s.v) : n; if (!Object.is(v, s.v)) { s.v = v; R.dirty = true; } };
      R.hooks[i] = s;
    }
    return [s.v, s.set];
  };
  R.useRef = (v) => { const i = R.i++; if (!R.hooks[i]) R.hooks[i] = { current: v }; return R.hooks[i]; };
  R.useMemo = (f, d) => { const i = R.i++; const s = R.hooks[i]; if (s && same(s.d, d)) return s.v; const v = f(); R.hooks[i] = { v, d }; return v; };
  R.useCallback = (f, d) => R.useMemo(() => f, d);
  R.useEffect = (f, d) => { const i = R.i++; const s = R.hooks[i]; if (s && d && same(s.d, d)) return; R.hooks[i] = { d, cleanup: s?.cleanup }; R.effects.push([i, f]); };
  R.useContext = () => null;
  return R;
}

function argOfUseCallback(src, name) {
  const m = new RegExp(`const\\s+${name}\\s*=\\s*useCallback\\s*\\(`).exec(src);
  if (!m) return null;
  let depth = 0;
  const start = m.index + m[0].length;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") { if (depth === 0) return src.slice(start, i); depth--; }
    else if (c === "," && depth === 0) return src.slice(start, i);
  }
  return null;
}

runCase(async () => {
  const require = createRequire(path.join(REPO, "package.json"));
  const ts = require("typescript");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "case-tm-reselect-"));
  try {
    const stubFile = {};
    let k = 0;
    for (const [spec, code] of Object.entries(STUBS)) { const f = path.join(dir, `stub${k++}.mjs`); fs.writeFileSync(f, code); stubFile[spec] = f; }
    const js = ts.transpileModule(fs.readFileSync(FILES.context, "utf8"), {
      fileName: "TaskMasterContext.tsx",
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    const unknown = [];
    const rewritten = js.replace(/(\bfrom\s*|\bimport\s+)(["'])([^"']+)\2/g, (m, lead, q, spec) => {
      if (!stubFile[spec]) { unknown.push(spec); return m; }
      return lead + JSON.stringify(pathToFileURL(stubFile[spec]).href);
    });
    if (unknown.length) return broken(`TaskMasterContext.tsx: imports the case has no stand-in for: ${unknown.join(", ")}`);
    const ctxOut = path.join(dir, "TaskMasterContext.mjs");
    fs.writeFileSync(ctxOut, rewritten);

    const R = makeReact();
    globalThis.__caseReact = R;
    const api = {
      reads: [],
      projectTaskmaster: async () => ({ ok: true, status: 200, json: async () => ({ taskmaster: { hasTaskmaster: true, status: "configured" } }) }),
      taskmaster: {
        tasks: async (id) => { api.reads.push(id); return { ok: true, status: 200, json: async () => ({ tasks: (TASKS[id] || []).map((t) => ({ ...t })) }) }; },
        mcpStatus: async () => ({ ok: true, status: 200, json: async () => ({ hasMCPServer: true }) }),
      },
    };
    globalThis.__caseApi = api;
    const mod = await import(pathToFileURL(ctxOut).href);
    if (typeof mod.TaskMasterProvider !== "function") return broken("TaskMasterContext.tsx: no TaskMasterProvider export");

    const log = [];
    let value = null;
    const render = () => {
      let n = 0;
      do {
        R.dirty = false; R.i = 0; R.effects = [];
        const el = mod.TaskMasterProvider({ children: null });
        value = el.props.value;
        log.push(value);
        for (const [i, f] of R.effects) {
          const h = R.hooks[i];
          if (typeof h.cleanup === "function") h.cleanup();
          const c = f();
          h.cleanup = typeof c === "function" ? c : undefined;
        }
      } while (R.dirty && ++n < 50);
    };
    const settle = async () => { for (let i = 0; i < 30; i++) { await new Promise((r) => setTimeout(r, 0)); if (R.dirty) render(); } };
    const ids = (v) => v.tasks.map((t) => t.id).join(",") || "-";
    const act = async (fn) => { const mark = log.length; const r0 = api.reads.length; fn(); render(); await settle(); return { seen: log.slice(mark), reads: api.reads.length - r0 }; };
    const keptA = (r) => {
      const bad = r.seen.find((v) => ids(v) !== "a1,a2" || v.nextTask?.id !== "a2");
      if (!bad) return null;
      return `list read ${ids(bad)} with next task ${bad.nextTask?.id ?? "none"} at a render, ended ${ids(value)} / next ${value.nextTask?.id ?? "none"}, ${r.reads} tasks read(s) started`;
    };

    render(); await settle();
    await act(() => value.setCurrentProject({ ...A }));
    if (ids(value) !== "a1,a2" || value.nextTask?.id !== "a2") return broken(`TaskMasterContext.tsx setCurrentProject: selecting A left tasks ${ids(value)}, next ${value.nextTask?.id ?? "none"} (the starting state never loaded)`);

    const ctxFails = [];
    const sideFails = [];

    // the sidebar's tap on the open project
    const arrow = argOfUseCallback(fs.readFileSync(FILES.sidebar, "utf8"), "handleProjectSelect");
    if (!arrow) sideFails.push("handleProjectSelect = useCallback(...) not found");
    else {
      let handler;
      try {
        const out = ts.transpileModule(`const __f = ${arrow};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
        const names = { onProjectSelect: () => {}, setCurrentProject: value.setCurrentProject, selectedProject: { ...A }, currentProject: value.currentProject };
        const scope = new Proxy({}, {
          has: (t, key) => typeof key === "string" && key !== "__f",
          get: (t, key) => (key === Symbol.unscopables ? undefined : key in names ? names[key] : globalThis[key]),
        });
        handler = new Function("__scope", `with (__scope) {\n${out}\nreturn __f;\n}`)(scope);
      } catch (e) { sideFails.push(`handleProjectSelect would not build: ${String(e?.message ?? e).split("\n")[0]}`); }
      if (handler) {
        const r = await act(() => handler({ ...A }));
        const why = keptA(r);
        if (why) sideFails.push(`tapping the already-open project: ${why}`);
      }
    }

    // put A's list back whatever the tap did, then the direct call every other caller makes
    await act(() => { void value.refreshTasks(); });
    {
      const r = await act(() => value.setCurrentProject({ ...A }));
      const why = keptA(r);
      if (why) ctxFails.push(`setCurrentProject with the same projectId: ${why}`);
    }

    // a real switch still drops A's data and shows B's
    {
      await act(() => { void value.refreshTasks(); });
      const r = await act(() => value.setCurrentProject({ ...B }));
      const stale = r.seen.find((v) => v.currentProject?.projectId === B.projectId && v.tasks.some((t) => t.id.startsWith("a")));
      if (stale) ctxFails.push(`switching to B showed A's tasks ${ids(stale)} under B`);
      if (ids(value) !== "b1" || value.nextTask?.id !== "b1") ctxFails.push(`switching to B ended with tasks ${ids(value)}, next ${value.nextTask?.id ?? "none"} (want b1)`);
      await act(() => value.setCurrentProject(null));
      if (value.tasks.length || value.nextTask) ctxFails.push(`selecting no project left tasks ${ids(value)}, next ${value.nextTask?.id ?? "none"}`);
    }

    const parts = [];
    if (ctxFails.length) parts.push(`${path.basename(PLACES.context)} setCurrentProject: ${ctxFails.join("; ")}`);
    if (sideFails.length) parts.push(`${path.basename(PLACES.sidebar)} handleProjectSelect: ${sideFails.join("; ")}`);
    if (parts.length) return broken(parts.join(" | "));
    return held("re-selecting A through the sidebar and setCurrentProject kept a1,a2 / next a2 at every render; B showed b1 with no A task under it; null cleared");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});