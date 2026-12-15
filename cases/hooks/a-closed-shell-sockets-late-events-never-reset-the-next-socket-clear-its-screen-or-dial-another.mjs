// protects: src/modules/shell/hooks/useShellConnection.ts, src/modules/shell/hooks/useShellRuntime.ts, src/modules/shell/hooks/useShellTerminal.ts
// writes: none
//
// Card "Shell: a closed socket's late onclose/onerror resets the NEW connection's state, so autoConnect can open a
// second socket". close() is asynchronous, so a closed socket's close/error/message events arrive after the next
// socket is dialled. This case checks that none of them reaches the hook's shared state.
// The case transpiles useShellConnection.ts and useShellRuntime.ts with the repo's typescript into its scratch folder.
// React, useShellTerminal, shellModifiers, selectedProvider, shared/constants (it pulls lucide-react) and
// getShellWebSocketUrl are stand-ins; any package resolves from the repo's node_modules; the real socket
// utils still run. It drives the hooks with a fake WebSocket that fires nothing on close():
//   useShellConnection.ts: driven directly with a closeSocket that leaves handlers on (the shape from before the
//     card). After the old socket's late events, once while the next socket is connecting and once after it
//     opened: one next socket, one init, still connected, no screen clear, no stale output written.
//   useShellRuntime.ts: the same two windows end to end through a session change, and closeSocket has nulled the
//     old socket's onopen/onmessage/onclose/onerror.
//   useShellTerminal.ts: its teardown closes through the shared closeSocket and closes no socket of its own. After
//     that closeSocket, the old socket's handlers are null, and its late close neither clears nor dials.
// SHELL_CONNECTION_FILE / SHELL_RUNTIME_FILE / SHELL_TERMINAL_FILE read other copies in place of the live files.
// A BROKEN line names each place that fails. Nothing outside the scratch folder is written.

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
  terminal: "src/modules/shell/hooks/useShellTerminal.ts",
};
const FILES = {
  connection: process.env.SHELL_CONNECTION_FILE || path.join(REPO, PLACES.connection),
  runtime: process.env.SHELL_RUNTIME_FILE || path.join(REPO, PLACES.runtime),
  terminal: process.env.SHELL_TERMINAL_FILE || path.join(REPO, PLACES.terminal),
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
  "export function useShellTerminal(opts) {",
  "  const h = globalThis.__caseHarness;",
  "  h.terminalOpts = opts;",
  "  if (!opts.terminalRef.current) opts.terminalRef.current = { cols: 80, rows: 24, write: (d) => h.writes.push(String(d)) };",
  "  if (!opts.fitAddonRef.current) opts.fitAddonRef.current = { fit() {} };",
  "  return { isInitialized: true, clearTerminalScreen: h.clear, disposeTerminal: h.dispose };",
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

function connectionProps(h) {
  const ref = (v) => ({ current: v });
  const wsRef = ref(null);
  return {
    wsRef,
    terminalRef: ref({ cols: 80, rows: 24, write: (d) => h.writes.push(String(d)) }),
    fitAddonRef: ref({ fit() {} }),
    selectedProjectRef: ref(PROJECT), selectedSessionRef: ref(S1), initialCommandRef: ref(null),
    isPlainShellRef: ref(false), bypassPermissionsRef: ref(false), onProcessCompleteRef: ref(null),
    isInitialized: true, autoConnect: true,
    // the closeSocket from before the card: closes and forgets, handlers left on, so only the guard can hold
    closeSocket: () => { const s = wsRef.current; if (!s) return; if (s.readyState <= 1) s.close(); wsRef.current = null; },
    clearTerminalScreen: () => { h.clears += 1; },
  };
}
const runtimeProps = () => ({
  selectedProject: PROJECT, selectedSession: S1, initialCommand: null, isPlainShell: false,
  bypassPermissions: false, minimal: false, autoConnect: true, isRestarting: false, onProcessComplete: null,
});

// One flow for both doors: mount, open #1, change session, then the old socket's late events.
function flow(mods, kind, window) {
  const wrong = [];
  const { r, h } = kind === "connection"
    ? start(connectionProps, (p) => mods.useShellConnection(p))
    : start(runtimeProps, (p) => mods.useShellRuntime(p));
  if (h.sockets.length !== 1) return [`mount dialled ${h.sockets.length} sockets, not 1`];
  const s1 = h.sockets[0];
  openSock(r, s1); runTimers(r, h);
  if (kind === "connection") r.act(() => r.result.disconnectFromShell());
  else r.act(() => { r.props = { ...r.props, selectedSession: S2 }; });
  if (h.sockets.length !== 2) return [`a session change dialled ${h.sockets.length - 1} sockets, not 1`];
  const s2 = h.sockets[1];
  if (kind === "runtime") {
    const left = attached(s1);
    if (left.length) wrong.push(`closeSocket left the old socket's ${left.join("/")} on`);
  }
  if (window === "open") { openSock(r, s2); runTimers(r, h); }
  const clears = h.clears, n = h.sockets.length, w = h.writes.length;
  if (window === "open") lateOutput(r, s1);
  lateDeath(r, s1);
  const when = window === "open" ? "after the next opened" : "while the next was connecting";
  if (h.sockets.length > n) wrong.push(`late close ${when} dialled ${h.sockets.length - n} more socket(s)`);
  if (h.clears > clears) wrong.push(`late close ${when} cleared the next screen`);
  if (h.writes.slice(w).some((x) => x.includes("STALE-OUTPUT"))) wrong.push("old socket's late output was written to the next screen");
  if (window === "open" && !r.result.isConnected) wrong.push("late close dropped isConnected under the open next socket");
  for (const s of h.sockets.slice(1)) if (s.readyState === 0) openSock(r, s);
  runTimers(r, h);
  const sent = h.sockets.slice(1).reduce((k, s) => k + inits(s), 0);
  if (sent !== 1) wrong.push(`session change sent ${sent} inits ${when}, not 1`);
  if (kind === "runtime" && r.result.wsRef.current !== s2) wrong.push("wsRef no longer holds the next socket");
  if (kind === "connection" && r.props.wsRef.current !== s2) wrong.push("wsRef no longer holds the next socket");
  return wrong;
}

function terminalTeardown(mods) {
  const wrong = [];
  const src = fs.readFileSync(FILES.terminal, "utf8");
  if (!/\bcloseSocket\(\)/.test(src)) wrong.push("its teardown no longer calls the shared closeSocket()");
  if (/wsRef\.current\??\.close\(/.test(src)) wrong.push("it closes wsRef's socket itself, around closeSocket");
  const { r, h } = start(runtimeProps, (p) => mods.useShellRuntime(p));
  const s1 = h.sockets[0];
  if (!s1) return [...wrong, "mount dialled no socket"];
  openSock(r, s1); runTimers(r, h);
  if (!h.terminalOpts || typeof h.terminalOpts.closeSocket !== "function") return [...wrong, "useShellRuntime hands it no closeSocket"];
  r.act(() => h.terminalOpts.closeSocket());
  const left = attached(s1);
  if (left.length) wrong.push(`after its teardown's closeSocket the old socket's ${left.join("/")} stay on`);
  const clears = h.clears, n = h.sockets.length;
  lateDeath(r, s1);
  if (h.clears > clears) wrong.push("the late close after teardown cleared the screen");
  if (h.sockets.length > n) wrong.push("the late close after teardown dialled a socket");
  return wrong;
}

runCase(async (t) => {
  const dir = await scratchDir(t, "shell-late-socket");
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
  const conn = await import(pathToFileURL(built.connection).href);
  const rt = await import(pathToFileURL(built.runtime).href);
  const mods = { useShellConnection: conn.useShellConnection, useShellRuntime: rt.useShellRuntime };
  const guard = (fn) => { try { return fn(); } catch (e) { return [`threw ${String(e && e.message || e).slice(0, 90)}`]; } };
  const found = {
    connection: [...guard(() => flow(mods, "connection", "connecting")), ...guard(() => flow(mods, "connection", "open"))],
    runtime: [...guard(() => flow(mods, "runtime", "connecting")), ...guard(() => flow(mods, "runtime", "open"))],
    terminal: guard(() => terminalTeardown(mods)),
  };
  const parts = [];
  for (const [place, list] of Object.entries(found)) {
    const uniq = [...new Set(list)];
    if (uniq.length) parts.push(`${path.basename(PLACES[place])}: ${uniq.join(", ")}`.slice(0, 125));
  }
  if (parts.length) return broken(parts.join("; "));
  return held("old socket's late message/error/close changed nothing in both windows: one next socket, one init, still connected, no clear; closeSocket nulls its 4 handlers, terminal teardown included");
});