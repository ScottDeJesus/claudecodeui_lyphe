// protects: src/modules/shell/hooks/useShellConnection.ts, src/modules/shell/hooks/useShellRuntime.ts, src/modules/shell/hooks/useShellTerminal.ts
// writes: none
//
// The shell's project changes while its session id stays the same: a project with no session selected, the
// standalone shell or the task-master setup shell (selectedSession null both times). useShellTerminal's effect
// is keyed by the project, so its teardown runs closeSocket() then disposeTerminal() and a new terminal stands.
// No disconnectFromShell runs, because only a changed session id calls it. The hook must still end up connected
// to the NEW project: one more socket is dialled, it sends an init whose projectPath is the new project's, wsRef
// holds it, and isConnected is true. Before card-b-153-c-2638 the old socket's close event reset isConnected and
// autoConnect dialled. Once closeSocket detaches the handlers, something else has to reset it.
// The case transpiles useShellConnection.ts and useShellRuntime.ts with the repo's typescript into its scratch
// folder. It runs them under node on a stand-in React (whose setStates in one effects flush render once, as React 18 batches them) and a fake WebSocket, and stands in for useShellTerminal
// with the same lifecycle (see TERMINAL_STUB). SHELL_CONNECTION_FILE / SHELL_RUNTIME_FILE read other copies.
// A BROKEN line says what the hook was left holding. Nothing outside the scratch folder is written.

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const SRC = path.join(REPO, "src");
const PLACES = {
  connection: "src/modules/shell/hooks/useShellConnection.ts",
  runtime: "src/modules/shell/hooks/useShellRuntime.ts",
};
const FILES = {
  connection: process.env.SHELL_CONNECTION_FILE || path.join(REPO, PLACES.connection),
  runtime: process.env.SHELL_RUNTIME_FILE || path.join(REPO, PLACES.runtime),
};
const HANDLERS = ["onopen", "onmessage", "onclose", "onerror"];
const PROJECT = { name: "case", path: "/tmp/case-project", fullPath: "/tmp/case-project" };
const S1 = { id: "case-session-1" };
const S2 = { id: "case-session-2" };

const REACT_STUB = [
  "const R = () => globalThis.__caseReact;",
  "export const useState = (v) => R().useState(v);",
  "export const useRef = (v) => R().useRef(v);",
  "export const useCallback = (f, d) => R().useCallback(f, d);",
  "export const useMemo = (f, d) => R().useMemo(f, d);",
  "export const useEffect = (f, d) => R().useEffect(f, d);",
  "export const useLayoutEffect = (f, d) => R().useEffect(f, d);",
  "export default { useState, useRef, useCallback, useMemo, useEffect, useLayoutEffect };",
].join("\n");
const TERMINAL_STUB = [
  "// the shape of useShellTerminal's own lifecycle: a terminal per project key, torn down by closeSocket() then",
  "// disposeTerminal(), isInitialized false at teardown and true again in the same effect run that stands the next terminal",
  "export function useShellTerminal(opts) {",
  "  const h = globalThis.__caseHarness; const R = globalThis.__caseReact;",
  "  const [isInitialized, setIsInitialized] = R.useState(false);",
  "  const key = (opts.selectedProject && (opts.selectedProject.fullPath || opts.selectedProject.path)) || '';",
  "  const clearTerminalScreen = R.useCallback(() => { h.clears += 1; }, [opts.terminalRef]);",
  "  const disposeTerminal = R.useCallback(() => { opts.terminalRef.current = null; opts.fitAddonRef.current = null; setIsInitialized(false); }, [opts.fitAddonRef, opts.terminalRef]);",
  "  R.useEffect(() => {",
  "    if (!opts.selectedProject || opts.isRestarting || opts.terminalRef.current) return;",
  "    opts.terminalRef.current = { cols: 80, rows: 24, write: (d) => h.writes.push(String(d)) };",
  "    opts.fitAddonRef.current = { fit() {} };",
  "    setIsInitialized(true); // synchronously in the effect body, as useShellTerminal.ts does: one commit with the teardown's false",
  "    return () => { opts.closeSocket(); disposeTerminal(); };",
  "  }, [opts.closeSocket, disposeTerminal, opts.isRestarting, Boolean(opts.selectedProject), opts.minimal, key]);",
  "  return { isInitialized, clearTerminalScreen, disposeTerminal };",
  "}",
].join("\n");
const MODIFIERS_STUB = "export function createShellModifierLatch() { return { applyToKey: (k) => k }; }";
const PROVIDER_STUB = "export function readSelectedProvider() { return 'claude'; }";

function buildModules(dir) {
  const require = createRequire(path.join(REPO, "package.json"));
  const ts = require("typescript");
  const out = new Map();
  const stubs = new Map([
    [path.join(SRC, "modules/shell/hooks/useShellTerminal.ts"), TERMINAL_STUB],
    [path.join(SRC, "modules/shell/utils/shellModifiers.ts"), MODIFIERS_STUB],
    [path.join(SRC, "shared/selectedProvider.ts"), PROVIDER_STUB],
  ]);
  // constants.ts pulls lucide-react for its icons: every name it exports is stood in for, the init delay as 0
  const constantsAbs = path.join(SRC, "shared/constants.ts");
  const constantNames = [...fs.readFileSync(constantsAbs, "utf8").matchAll(/export\s+(?:const|let|function)\s+(\w+)/g)].map((m) => m[1]);
  stubs.set(constantsAbs, [...new Set(constantNames)].map((n) => `export const ${n} = ${n === "TERMINAL_INIT_DELAY_MS" ? "0" : "undefined"};`).join("\n") + "\nexport const TERMINAL_INIT_DELAY_MS_SEEN = true;\n");
  const sources = new Map([
    [path.join(REPO, PLACES.connection), FILES.connection],
    [path.join(REPO, PLACES.runtime), FILES.runtime],
  ]);
  const reactOut = path.join(dir, "react.mjs");
  fs.writeFileSync(reactOut, REACT_STUB);
  const socketReal = path.join(SRC, "modules/shell/utils/socket.ts");
  const resolveFile = (base) => {
    for (const c of [base, base + ".ts", base + ".tsx", base + ".js", base + ".mjs", path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    }
    return null;
  };
  const nameFor = (abs, tag) => path.join(dir, path.relative(REPO, abs).replace(/[\\/]/g, "__").replace(/\.[^.]+$/, "") + tag + ".mjs");
  const load = (abs, real = false) => {
    if (!real && abs === socketReal) {
      const key = abs + "#wrap";
      if (out.has(key)) return out.get(key);
      const target = nameFor(abs, ".wrap");
      out.set(key, target);
      const realOut = load(abs, true);
      fs.writeFileSync(target, "export * from " + JSON.stringify(pathToFileURL(realOut).href) + ";\nexport function getShellWebSocketUrl() { return 'ws://case.invalid/shell'; }\n");
      return target;
    }
    if (out.has(abs)) return out.get(abs);
    const target = nameFor(abs, "");
    out.set(abs, target);
    if (stubs.has(abs)) { fs.writeFileSync(target, stubs.get(abs)); return target; }
    const code = fs.readFileSync(sources.get(abs) || abs, "utf8");
    const js = ts.transpileModule(code, {
      fileName: abs,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    const rewritten = js.replace(/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])([^"']+)\2/g, (m, lead, q, spec) => {
      let next;
      if (spec === "react") return lead + JSON.stringify(pathToFileURL(reactOut).href);
      if (spec.startsWith("@/")) next = resolveFile(path.join(SRC, spec.slice(2)));
      else if (spec.startsWith(".")) next = resolveFile(path.resolve(path.dirname(abs), spec));
      else return lead + JSON.stringify(import.meta.resolve(spec)); // a package: the repo's node_modules, met from this case's folder
      if (!next) throw new Error(`${path.relative(REPO, abs)} imports ${spec}, which resolves to no file`);
      return lead + JSON.stringify(pathToFileURL(load(next)).href);
    });
    fs.writeFileSync(target, rewritten);
    return target;
  };
  return {
    connection: load(path.join(REPO, PLACES.connection)),
    runtime: load(path.join(REPO, PLACES.runtime)),
  };
}

function makeReact() {
  const r = { slots: [], i: 0, effects: [], dirty: false, fn: null, props: null, result: null };
  const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, k) => Object.is(x, b[k]));
  r.useState = (init) => {
    const i = r.i++;
    if (!r.slots[i]) r.slots[i] = { v: typeof init === "function" ? init() : init };
    const s = r.slots[i];
    if (!s.set) s.set = (next) => { const v = typeof next === "function" ? next(s.v) : next; if (!Object.is(v, s.v)) { s.v = v; r.dirty = true; } };
    return [s.v, s.set];
  };
  r.useRef = (init) => { const i = r.i++; if (!r.slots[i]) r.slots[i] = { current: init }; return r.slots[i]; };
  r.useCallback = (f, deps) => { const i = r.i++; const s = r.slots[i]; if (s && same(s.deps, deps)) return s.v; r.slots[i] = { v: f, deps }; return f; };
  r.useMemo = (f, deps) => { const i = r.i++; const s = r.slots[i]; if (s && same(s.deps, deps)) return s.v; const v = f(); r.slots[i] = { v, deps }; return v; };
  r.useEffect = (f, deps) => { const i = r.i++; const s = r.slots[i]; if (s && s.ran && deps && same(s.deps, deps)) return; r.effects.push({ i, f, deps, prev: s }); };
  r.render = () => {
    let rounds = 0;
    do {
      if (++rounds > 50) throw new Error("the hook re-rendered 50 times without settling");
      r.dirty = false; r.i = 0; r.effects = [];
      r.result = r.fn(r.props);
      for (const e of r.effects) {
        if (e.prev && typeof e.prev.cleanup === "function") e.prev.cleanup();
        const c = e.f();
        r.slots[e.i] = { ran: true, deps: e.deps, cleanup: typeof c === "function" ? c : null };
      }
    } while (r.dirty);
  };
  r.act = (fn) => { fn(); r.render(); };  // one batch, as React batches a socket handler's setStates
  return r;
}

class FakeSocket {
  static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
  CONNECTING = 0; OPEN = 1; CLOSING = 2; CLOSED = 3;
  constructor(url) {
    const h = globalThis.__caseHarness;
    this.url = url; this.readyState = 0; this.sent = [];
    this.onopen = null; this.onmessage = null; this.onclose = null; this.onerror = null;
    h.sockets.push(this);
  }
  send(d) { this.sent.push(String(d)); }
  close() { if (this.readyState < 2) this.readyState = 2; } // no event now: a browser's close event comes later
}

function start(makeProps, fn) {
  const h = { sockets: [], timers: [], writes: [], clears: 0, terminalOpts: null };
  h.clear = () => { h.clears += 1; };
  h.dispose = () => {};
  const r = makeReact();
  globalThis.__caseHarness = h;
  globalThis.__caseReact = r;
  r.fn = fn;
  r.props = makeProps(h);
  r.render();
  return { r, h };
}
const openSock = (r, s) => r.act(() => { s.readyState = 1; if (typeof s.onopen === "function") s.onopen.call(s, {}); });
const runTimers = (r, h) => r.act(() => { while (h.timers.length) h.timers.shift()(); });
const inits = (s) => s.sent.filter((x) => { try { return JSON.parse(x).type === "init"; } catch { return false; } }).length;
const lateDeath = (r, s) => r.act(() => { s.readyState = 3; for (const k of ["onerror", "onclose"]) if (typeof s[k] === "function") s[k].call(s, {}); });
const lateOutput = (r, s) => r.act(() => { if (typeof s.onmessage === "function") s.onmessage.call(s, { data: JSON.stringify({ type: "output", data: "STALE-OUTPUT" }) }); });
const attached = (s) => HANDLERS.filter((k) => s[k] !== null && s[k] !== undefined);


const P2 = { name: "case-two", path: "/tmp/case-project-two", fullPath: "/tmp/case-project-two" };
const initsOf = (s) => s.sent.map((x) => { try { return JSON.parse(x); } catch { return null; } }).filter((m) => m && m.type === "init");

runCase(async (t) => {
  const dir = await scratchDir(t, "shell-project-switch");
  const store = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.WebSocket = FakeSocket;
  globalThis.window = {
    setTimeout: (f) => { globalThis.__caseHarness.timers.push(f); return globalThis.__caseHarness.timers.length; },
    clearTimeout() {},
    location: { protocol: "http:", host: "case.invalid", hostname: "case.invalid", port: "", origin: "http://case.invalid" },
    localStorage: store, addEventListener() {}, removeEventListener() {},
  };
  if (!globalThis.localStorage) globalThis.localStorage = store;
  const built = buildModules(dir);
  const rt = await import(pathToFileURL(built.runtime).href);
  const props = () => ({
    selectedProject: PROJECT, selectedSession: null, initialCommand: null, isPlainShell: false,
    bypassPermissions: false, minimal: false, autoConnect: true, isRestarting: false, onProcessComplete: null,
  });
  const { r, h } = start(props, (p) => rt.useShellRuntime(p));
  runTimers(r, h);
  if (h.sockets.length !== 1) return broken(`mount on project one dialled ${h.sockets.length} sockets, not 1`);
  const s1 = h.sockets[0];
  openSock(r, s1); runTimers(r, h);
  if (!r.result.isConnected) return broken("the first project's socket opened but isConnected is false");
  r.act(() => { r.props = { ...r.props, selectedProject: P2 }; });
  runTimers(r, h);
  lateDeath(r, s1); // the browser's close event for the old socket, late, as it always arrives
  runTimers(r, h);
  for (const s of h.sockets.slice(1)) if (s.readyState === 0) { openSock(r, s); runTimers(r, h); }
  const next = h.sockets.slice(1);
  const toP2 = next.flatMap(initsOf).filter((m) => m.projectPath === P2.fullPath).length;
  const cur = r.result.wsRef.current;
  const state = `sockets after the switch=${next.length}, inits for project two=${toP2}, wsRef=${cur ? "socket #" + (h.sockets.indexOf(cur) + 1) : "null"}, isConnected=${r.result.isConnected}, isConnecting=${r.result.isConnecting}`;
  if (next.length !== 1 || toP2 !== 1 || !cur || cur.readyState !== 1 || !r.result.isConnected) {
    return broken(`switching project with the same (null) session left the shell without a live socket for the new project: ${state}`);
  }
  return held(`a project switch with the same session dialled one socket for the new project and sent it one init; ${state}`);
});
