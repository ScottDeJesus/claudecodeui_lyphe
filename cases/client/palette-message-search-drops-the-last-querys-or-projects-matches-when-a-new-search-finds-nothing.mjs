// protects: src/modules/command-palette/hooks/useSessionMessageSearch.ts
// writes: none
// Command palette message search after it stopped keeping an earlier search's matches (card: Command palette message search
// keeps the previous query's matches when a new query finds nothing). The case compiles the hook's source with the repo's
// esbuild (else typescript), hands it a small React stand-in (useState/useRef/useEffect/useMemo/useCallback with deps),
// a fake EventSource and fake timers, and drives it: a query with hits, then a new query with none; a project change with the
// query kept; and a new query with its own hits. Nothing of the app runs, no network, no model.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = "src/modules/command-palette/hooks/useSessionMessageSearch.ts";
const ABS = path.join(REPO, FILE);

function transpile(source) {
  const req = createRequire(path.join(REPO, "package.json"));
  let esbuild = null;
  try { esbuild = req("esbuild"); } catch { esbuild = null; }
  if (esbuild) return esbuild.transformSync(source, { loader: "ts", format: "cjs", target: "es2022" }).code;
  const ts = req("typescript");
  return ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
}

const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));

/** One mounted hook: a React stand-in, timers and EventSources the case drives by hand. */
function mount(hook) {
  const slots = [];
  let idx = 0, pending = [], props = [], out, busy = false, dirty = false;
  const React = {
    useState(init) {
      const i = idx++;
      if (!(i in slots)) slots[i] = { v: typeof init === "function" ? init() : init };
      const s = slots[i];
      return [s.v, (nv) => {
        const val = typeof nv === "function" ? nv(s.v) : nv;
        if (Object.is(val, s.v)) return;
        s.v = val;
        if (busy) dirty = true; else render();
      }];
    },
    useRef(init) { const i = idx++; if (!(i in slots)) slots[i] = { current: init }; return slots[i]; },
    useMemo(f, deps) { const i = idx++; const s = slots[i]; if (s && same(s.deps, deps)) return s.v; slots[i] = { v: f(), deps }; return slots[i].v; },
    useCallback(f, deps) { return React.useMemo(() => f, deps); },
    useEffect(f, deps) { const i = idx++; const s = slots[i]; if (s && deps && same(s.deps, deps)) return; pending.push({ i, f, deps }); },
  };
  React.useLayoutEffect = React.useEffect;
  React.default = React;
  function render(next) {
    if (next) props = next;
    busy = true;
    do {
      dirty = false; idx = 0; pending = [];
      out = hook(...props);
      for (const p of pending) {
        slots[p.i]?.cleanup?.();
        const c = p.f();
        slots[p.i] = { deps: p.deps, cleanup: typeof c === "function" ? c : undefined };
      }
    } while (dirty);
    busy = false;
    return out;
  }
  return { React, render, items: () => out };
}

runCase(async () => {
  if (!fs.existsSync(ABS)) return broken(FILE + " is gone: the palette's message search has no hook to read");
  let code;
  try { code = transpile(fs.readFileSync(ABS, "utf8")); } catch (error) {
    return cannotRun("could not compile " + FILE + ": " + String(error?.message ?? error).split("\n")[0]);
  }
  let timers = [];
  let tid = 0;
  const sources = [];
  class FakeEventSource {
    constructor(url) { this.url = url; this.closed = false; this.listeners = {}; sources.push(this); }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn); }
    close() { this.closed = true; }
    emit(type, data) {
      if (this.closed) return;
      const evt = { type, data: data === undefined ? undefined : JSON.stringify(data) };
      for (const fn of [...(this.listeners[type] || [])]) fn(evt);
      const on = this["on" + type]; if (typeof on === "function") on(evt);
    }
  }
  const fakeSetTimeout = (fn) => { const id = ++tid; timers.push({ id, fn }); return id; };
  const fakeClearTimeout = (id) => { timers = timers.filter((t) => t.id !== id); };
  const flush = () => { while (timers.length) { const t = timers.shift(); t.fn(); } };
  const api = { api: new Proxy({}, { get: (_, k) => (k === "searchConversationsUrl" ? (q) => "/api/search?q=" + encodeURIComponent(q) : () => "") }) };

  function fresh() {
    let hookFn;
    const m = mount((...a) => hookFn(...a));
    const holder = { React: m.React };
    const mod = { exports: {} };
    const req = (name) => (name === "react" ? holder.React : name.endsWith("/api") ? api : {});
    try {
      new Function("require", "module", "exports", "setTimeout", "clearTimeout", "EventSource", code)(req, mod, mod.exports, fakeSetTimeout, fakeClearTimeout, FakeEventSource);
      hookFn = mod.exports.useSessionMessageSearch;
    } catch (error) { throw new Error("load: " + String(error?.message ?? error).split("\n")[0]); }
    if (typeof hookFn !== "function") throw new Error("no useSessionMessageSearch export");
    timers = []; sources.length = 0;
    return m;
  }
  const hit = (projectId, id, snippet) => ({ projectResult: { projectId, projectName: projectId, sessions: [{ sessionId: id, provider: "claude", sessionSummary: id + " chat", matches: [{ snippet }] }] } });
  const ids = (m) => JSON.stringify((m.items() || []).map((x) => x.sessionId));
  const last = () => sources[sources.length - 1];

  const wrong = [];
  const notes = [];
  try {
    // 1. A query with hits, then a longer query with none in this project.
    let m = fresh();
    m.render(["p1", "foo", true]); flush();
    last().emit("result", hit("p1", "s-foo", "foo bar")); last().emit("done");
    if (ids(m) !== '["s-foo"]') wrong.push("query 'foo' with one hit shows " + ids(m) + ", not [\"s-foo\"]");
    m.render(["p1", "foozz", true]); flush();
    last().emit("done");
    notes.push("'foo'→'foozz' (no hits) ends with " + ids(m));
    if (ids(m) !== "[]") wrong.push("query change 'foo'→'foozz' that finds nothing still lists " + ids(m) + " (the previous query's matches)");

    // 2. Project changes, query kept; the new search's only result is for the old project.
    m = fresh();
    m.render(["p1", "foo", true]); flush();
    last().emit("result", hit("p1", "s-p1", "foo in p1")); last().emit("done");
    m.render(["p2", "foo", true]); flush();
    last().emit("result", hit("p1", "s-p1", "foo in p1")); last().emit("done");
    notes.push("project p1→p2 with 'foo' (no p2 hits) ends with " + ids(m));
    if (ids(m) !== "[]") wrong.push("project change p1→p2 with no hits in p2 still lists " + ids(m) + " (the old project's matches)");

    // 3. A new query that has hits shows only its own.
    m = fresh();
    m.render(["p1", "foo", true]); flush();
    last().emit("result", hit("p1", "s-foo", "foo")); last().emit("done");
    m.render(["p1", "food", true]); flush();
    last().emit("result", hit("p1", "s-food", "food")); last().emit("done");
    notes.push("'foo'→'food' (one hit) ends with " + ids(m));
    if (ids(m) !== '["s-food"]') wrong.push("query change 'foo'→'food' with one hit lists " + ids(m) + ", not only [\"s-food\"]");
  } catch (error) {
    return cannotRun("could not drive " + FILE + ": " + String(error?.message ?? error).split("\n")[0]);
  }
  if (wrong.length) return broken(FILE + ": " + wrong.join("; "));
  return held(FILE + " starts each new search empty: " + notes.join("; "));
});