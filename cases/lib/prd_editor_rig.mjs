// prd_editor_rig.mjs — the PRD editor's hooks and components run under node with no browser: a hand-made document
// (window > document > html > body > a CodeMirror editor node) whose keydown dispatch walks capture then bubble the way
// a browser does, the browser globals the prd-editor modules read stood in (fetch answers the PRD list the case sets,
// confirm answers what the case sets), and a stand-in React dispatcher that keeps hook slots across renders and runs
// effects after each render. Elements a component returns are data: children are found by their props, never rendered
// unless the case mounts them. Nothing is written anywhere; every global and the dispatcher are put back on defer.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

export const REPO = fileURLToPath(new URL("../../", import.meta.url));
const SRC_TSCONFIG = REPO + "tsconfig.json";
const REEXEC_MARK = "PRD_EDITOR_RIG_REEXEC";

// src/ resolves `@/` through the root tsconfig.json; a runner on the server's tsconfig is asked again on the root one.
export function runUnderSrcTsconfig(caseUrl) {
  if (process.env.TSX_TSCONFIG_PATH === SRC_TSCONFIG || process.env[REEXEC_MARK]) return;
  const child = spawnSync(process.execPath, [...process.execArgv, fileURLToPath(caseUrl), ...process.argv.slice(2)], {
    stdio: "inherit",
    env: { ...process.env, TSX_TSCONFIG_PATH: SRC_TSCONFIG, [REEXEC_MARK]: "1" },
  });
  process.exit(child.status ?? 2);
}

export const loadReact = () => createRequire(REPO + "package.json")("react");
export const importSrc = (rel) => import(pathToFileURL(REPO + rel).href);
export const firstLine = (e) => String(e?.message ?? e).split("\n")[0];

class FakeNode {
  constructor(name, parent = null) {
    this.nodeName = name;
    this.parentNode = parent;
    this.listeners = [];
    this.style = {};
    this.classList = { contains: () => false, add() {}, remove() {}, toggle() {} };
  }
  addEventListener(type, fn, opts) {
    if (!fn) return;
    const capture = opts === true || Boolean(opts && opts.capture);
    if (this.listeners.some((l) => l.type === type && l.fn === fn && l.capture === capture)) return;
    this.listeners.push({ type, fn, capture, once: Boolean(opts && opts.once) });
  }
  removeEventListener(type, fn, opts) {
    const capture = opts === true || Boolean(opts && opts.capture);
    this.listeners = this.listeners.filter((l) => !(l.type === type && l.fn === fn && l.capture === capture));
  }
  contains(other) {
    for (let n = other; n; n = n.parentNode) if (n === this) return true;
    return false;
  }
  closest() { return null; }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  getAttribute() { return null; }
  hasAttribute() { return false; }
  setAttribute() {}
  removeAttribute() {}
  appendChild(c) { return c; }
  removeChild(c) { return c; }
  focus() {}
  blur() {}
}

/** One keydown dispatched at `target`: capture from the window down, the target, then bubble back up. */
export function press(target, key, mods = {}) {
  let stopped = false;
  let immediate = false;
  const path = [];
  for (let n = target; n; n = n.parentNode) path.push(n);
  const ev = {
    type: "keydown", key, code: key === "Escape" ? "Escape" : "Key" + key.toUpperCase(),
    ctrlKey: Boolean(mods.ctrl), metaKey: false, shiftKey: false, altKey: false, repeat: false, isComposing: false,
    bubbles: true, cancelable: true, defaultPrevented: false, target, srcElement: target, currentTarget: null,
    eventPhase: 0, timeStamp: Date.now(),
    preventDefault() { this.defaultPrevented = true; },
    stopPropagation() { stopped = true; },
    stopImmediatePropagation() { stopped = true; immediate = true; },
    composedPath() { return path; },
  };
  const fire = (node, capture) => {
    for (const l of [...node.listeners]) {
      if (l.type !== "keydown" || l.capture !== capture || !node.listeners.includes(l)) continue;
      if (l.once) node.removeEventListener(l.type, l.fn, { capture });
      ev.currentTarget = node;
      if (typeof l.fn === "function") l.fn.call(node, ev); else l.fn.handleEvent(ev);
      if (immediate) return;
    }
  };
  for (let i = path.length - 1; i >= 1; i -= 1) { ev.eventPhase = 1; fire(path[i], true); if (stopped) return ev; }
  ev.eventPhase = 2;
  fire(target, true); if (stopped) return ev;
  fire(target, false); if (stopped) return ev;
  for (let i = 1; i < path.length; i += 1) { ev.eventPhase = 3; fire(path[i], false); if (stopped) return ev; }
  return ev;
}

/** A React-style key event for a handler found on an element's props. */
export const reactKey = (key) => {
  const ev = { key, type: "keydown", defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} };
  ev.nativeEvent = ev;
  return ev;
};

function makeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
    clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; },
  };
}

export function installDom(defer) {
  const window = new FakeNode("window");
  const document = new FakeNode("#document", window);
  const html = new FakeNode("HTML", document);
  const body = new FakeNode("BODY", html);
  const editor = new FakeNode("DIV", body);
  editor.className = "cm-editor";
  editor.closest = (sel) => (/cm-/.test(String(sel)) ? editor : null);
  Object.assign(document, {
    documentElement: html, body, head: new FakeNode("HEAD", html), activeElement: body, cookie: "", readyState: "complete",
    visibilityState: "visible", hidden: false, defaultView: window, hasFocus: () => true,
    createElement: (tag) => Object.assign(new FakeNode(String(tag).toUpperCase()), { click() {} }),
    createTextNode: () => new FakeNode("#text"), getElementById: () => null, compatMode: "CSS1Compat",
    createElementNS: (ns, tag) => Object.assign(new FakeNode(String(tag).toUpperCase()), { click() {} }),
    createComment: () => new FakeNode("#comment"), createDocumentFragment: () => new FakeNode("#document-fragment"),
    getElementsByTagName: () => [], getElementsByClassName: () => [], getElementsByName: () => [],
    createRange: () => ({ setStart() {}, setEnd() {}, getBoundingClientRect: () => ({}), getClientRects: () => [] }),
    getSelection: () => null, execCommand: () => false, queryCommandSupported: () => false,
  });
  const asks = { confirm: [], alert: [] };
  let confirmAnswer = true;
  let prdFiles = [];
  const fetchCalls = [];
  const media = () => ({ matches: false, media: "", onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false });
  Object.assign(window, {
    document, window, self: window, localStorage: makeStorage(), sessionStorage: makeStorage(),
    location: { href: "http://localhost:5183/", origin: "http://localhost:5183", protocol: "http:", host: "localhost:5183", hostname: "localhost", port: "5183", pathname: "/", search: "", hash: "", reload() {}, assign() {}, replace() {} },
    innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, matchMedia: media,
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    requestAnimationFrame: (cb) => setTimeout(() => cb(Date.now()), 0), cancelAnimationFrame: (h) => clearTimeout(h),
    confirm: (q) => { asks.confirm.push(String(q)); return confirmAnswer; },
    alert: (m) => { asks.alert.push(String(m)); },
    fetch: async (url, init = {}) => {
      fetchCalls.push({ url: String(url), method: init.method || "GET" });
      const answer = { prdFiles, prds: prdFiles, success: true };
      return { ok: true, status: 200, statusText: "OK", headers: new Headers({ "content-type": "application/json" }), json: async () => answer, text: async () => JSON.stringify(answer), clone() { return this; } };
    },
    HTMLElement: FakeNode, Element: FakeNode, HTMLInputElement: class extends FakeNode {}, HTMLTextAreaElement: class extends FakeNode {},
    KeyboardEvent: class {},
  });
  // A module that reads its globals off `window` (typed arrays, URL, TextEncoder ...) finds node's own.
  for (const n of Object.getOwnPropertyNames(globalThis)) {
    if (n in window) continue;
    try { window[n] = globalThis[n]; } catch {}
  }
  const names = ["window", "document", "self", "localStorage", "sessionStorage", "location", "matchMedia", "getComputedStyle",
    "requestAnimationFrame", "cancelAnimationFrame", "confirm", "alert", "fetch", "HTMLElement", "Element",
    "HTMLInputElement", "HTMLTextAreaElement", "KeyboardEvent"];
  const saved = names.map((n) => [n, Object.getOwnPropertyDescriptor(globalThis, n)]);
  for (const n of names) Object.defineProperty(globalThis, n, { value: window[n], configurable: true, writable: true });
  defer(() => {
    for (const [n, d] of saved) { if (d) Object.defineProperty(globalThis, n, d); else delete globalThis[n]; }
  });
  return {
    window, document, body, editor, asks, fetchCalls,
    setConfirm: (v) => { confirmAnswer = v; },
    setPrdFiles: (list) => { prdFiles = list; },
  };
}

const sameDeps = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));

/** Mount function components on a stand-in dispatcher: state survives renders, effects run after each render. */
export function hooksRenderer(React, defer) {
  const holder = React.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED?.ReactCurrentDispatcher;
  if (!holder) throw new Error("this React has no ReactCurrentDispatcher to stand a dispatcher in");
  const live = [];
  function mount(Comp, props) {
    const inst = { Comp, props, slots: [], index: 0, effects: [], dirty: false, out: null, alive: true };
    const slot = (make) => { const i = inst.index++; if (!(i in inst.slots)) inst.slots[i] = make(); return inst.slots[i]; };
    const touch = () => { if (inst.alive) inst.dirty = true; };
    const effect = (create, deps) => {
      const s = slot(() => ({ isEffect: true, fresh: true, deps: undefined, cleanup: null }));
      if (s.fresh || !deps || !sameDeps(s.deps, deps)) { s.fresh = false; s.deps = deps; s.create = create; inst.effects.push(s); }
    };
    const dispatcher = {
      readContext: (ctx) => ctx._currentValue,
      useContext: (ctx) => ctx._currentValue,
      useState: (init) => {
        const s = slot(() => ({ v: typeof init === "function" ? init() : init }));
        if (!s.set) s.set = (next) => { const v = typeof next === "function" ? next(s.v) : next; if (!Object.is(v, s.v)) { s.v = v; touch(); } };
        return [s.v, s.set];
      },
      useReducer: (reducer, arg, init) => {
        const s = slot(() => ({ v: init ? init(arg) : arg }));
        if (!s.set) s.set = (action) => { const v = reducer(s.v, action); if (!Object.is(v, s.v)) { s.v = v; touch(); } };
        return [s.v, s.set];
      },
      useRef: (v) => slot(() => ({ current: v })),
      useMemo: (fn, deps) => {
        const s = slot(() => ({ fresh: true }));
        if (s.fresh || !deps || !sameDeps(s.deps, deps)) { s.fresh = false; s.v = fn(); s.deps = deps; }
        return s.v;
      },
      useCallback: (fn, deps) => dispatcher.useMemo(() => fn, deps),
      useEffect: effect, useLayoutEffect: effect, useInsertionEffect: effect,
      useImperativeHandle: (ref, make, deps) => effect(() => { if (typeof ref === "function") ref(make()); else if (ref) ref.current = make(); }, deps),
      useDebugValue: () => {},
      useId: () => slot(() => ({ v: ":case" + inst.index + ":" })).v,
      useSyncExternalStore: (subscribe, get) => get(),
      useTransition: () => [false, (fn) => fn()],
      useDeferredValue: (v) => v,
    };
    inst.render = () => {
      inst.index = 0;
      inst.dirty = false;
      const prev = holder.current;
      holder.current = dispatcher;
      try { inst.out = inst.Comp(inst.props); } finally { holder.current = prev; }
      const due = inst.effects.splice(0);
      for (const s of due) if (s.cleanup) { s.cleanup(); s.cleanup = null; }
      for (const s of due) { const c = s.create(); s.cleanup = typeof c === "function" ? c : null; }
      return inst.out;
    };
    inst.unmount = () => {
      if (!inst.alive) return;
      inst.alive = false;
      for (const s of inst.slots) if (s && s.isEffect && s.cleanup) { s.cleanup(); s.cleanup = null; }
    };
    live.push(inst);
    inst.render();
    return inst;
  }
  defer(() => { for (const inst of live) inst.unmount(); });
  return { mount };
}

/** Let timers and promises run, re-rendering every mounted instance whose state moved, until it all stands still. */
export async function settle(...insts) {
  for (let k = 0; k < 60; k += 1) {
    await new Promise((r) => setTimeout(r, 5));
    let moved = false;
    for (const i of insts) if (i.alive && i.dirty) { i.render(); moved = true; }
    if (!moved && k >= 8) return;
  }
}

export function allElements(node, out = []) {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) { for (const c of node) allElements(c, out); return out; }
  if (node.props) { out.push(node); allElements(node.props.children, out); }
  return out;
}

export const findElement = (node, test) => allElements(node).find((e) => test(e)) ?? null;