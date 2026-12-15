// protects: src/modules/mcp/hooks/useMcpServers.ts
// writes: none
//
// A failed or partial MCP servers load must not be cached as if it were whole (30s window): the next visit refetches.
// The case transpiles useMcpServers.ts with the repo's typescript into its scratch folder and runs useMcpServers under node
// on a stand-in React (state, memo, callback, effects; a render loop that settles pending loads) and a stand-in
// api that answers every request from a script and logs it. Two exits of the refresh are walked, each on a fresh
// copy of the module (its cache empty): no projects (user scope fails) and one project (the project scope fails while the user scope and local scope succeed).
// Visit 1 of the claude tab has one request fail; the tab is then switched to codex and back to claude (visit 3).
// Held: visit 3 asks the server again and shows the full list. BROKEN names the exit that replayed the cached
// partial list instead. MCP_SERVERS_HOOK_FILE reads another copy. Nothing outside the scratch folder is written.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { broken, held, runCase, CannotRun } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const PLACE = "src/modules/mcp/hooks/useMcpServers.ts";
const FILE = process.env.MCP_SERVERS_HOOK_FILE || path.join(REPO, PLACE);
const PROJECT = { projectId: "case-project", name: "case-project", displayName: "Case Project", path: "/tmp/case-project", fullPath: "/tmp/case-project" };
const SCENARIOS = [
  { id: "noproj", label: "no-project exit (user scope failed)", projects: false, full: "user:-" },
  { id: "proj", label: "project exit (project scope failed beside a good user scope)", projects: true, full: "local:/tmp/case-project,project:/tmp/case-project,user:-" },
];

const STUBS = {
  react: [
    "const R = () => globalThis.__caseReact;",
    "export const useState = (v) => R().useState(v);",
    "export const useRef = (v) => R().useRef(v);",
    "export const useCallback = (f, d) => R().useCallback(f, d);",
    "export const useMemo = (f, d) => R().useMemo(f, d);",
    "export const useEffect = (f, d) => R().useEffect(f, d);",
    "export default { useState, useRef, useCallback, useMemo, useEffect };",
  ].join("\n"),
  "@/shared/api": "export const api = { providers: new Proxy({}, { get: (_, k) => (...a) => globalThis.__caseProviders[k](...a) }) };",
  "@/shared/types": "export {};",
  "@/shared/constants": "const all = ['user','project','local']; export const MCP_GLOBAL_SUPPORTED_TRANSPORTS = ['stdio','http']; export const MCP_PROVIDER_NAMES = {}; export const MCP_SUPPORTED_SCOPES = new Proxy({}, { get: () => all });",
  "@/modules/mcp/utils/mcpFormatting": "export const createMcpPayloadFromForm = () => ({}); export const getErrorMessage = (e) => (e && e.message) || String(e); export const getProjectPath = (p) => p.fullPath || p.path || ''; export const isMcpScope = (v) => ['user','project','local'].includes(v); export const isMcpTransport = (v) => ['stdio','http','sse'].includes(v);",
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
  return R;
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

function answer(provider, key, list, failing) {
  if (failing) return { ok: false, json: async () => ({ success: false, error: { message: `case-boom ${key}` } }) };
  return { ok: true, json: async () => ({ success: true, data: { provider, servers: list } }) };
}

async function walk(hookName, href, scenario) {
  const mod = await import(`${href}?scenario=${scenario.id}`);
  const hook = mod[hookName];
  if (typeof hook !== "function") throw new CannotRun(`${PLACE} exports no ${hookName}`);
  const R = makeReact();
  globalThis.__caseReact = R;
  globalThis.window = { setTimeout, clearTimeout, confirm: () => true };
  const calls = [];
  let visit = 1;
  globalThis.__caseProviders = {
    mcpServers: async (provider, o) => {
      const key = `${o.scope}:${o.workspacePath || "-"}`;
      calls.push({ provider, key });
      const failing = provider === "claude" && visit === 1 && (scenario.id === "noproj" ? o.scope === "user" : o.scope === "project");
      return answer(provider, key, [{ name: key, scope: o.scope, transport: "stdio", command: "x" }], failing);
    },
  };
  const render = (props) => {
    R.i = 0; R.effects = []; R.dirty = false;
    const out = hook(props);
    for (const [i, f] of R.effects) { R.hooks[i].cleanup?.(); const c = f(); R.hooks[i].cleanup = typeof c === "function" ? c : undefined; }
    return out;
  };
  const settle = async (props) => {
    render(props);
    for (let n = 0; n < 40; n++) { await tick(); if (R.dirty) render(props); }
    return render(props);
  };
  const projects = scenario.projects ? [PROJECT] : [];
  const count = () => calls.filter((c) => c.provider === "claude").length;
  const first = await settle({ selectedProvider: "claude", currentProjects: projects });
  const firstCalls = count();
  if (!first.loadError) throw new CannotRun(`${scenario.label}: the failed request did not surface as loadError on the first visit — the stand-in does not drive the hook`);
  visit = 2;
  await settle({ selectedProvider: "codex", currentProjects: projects });
  const third = await settle({ selectedProvider: "claude", currentProjects: projects });
  const names = (third.servers || []).map((x) => x.name).sort().join(",");
  return { refetched: count() > firstCalls, names, error: third.loadError, extra: count() - firstCalls };
}

runCase(async () => {
  const require = createRequire(path.join(REPO, "package.json"));
  const ts = require("typescript");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "case-failed-load-cache-"));
  try {
    const stubFile = {};
    let k = 0;
    for (const [spec, code] of Object.entries(STUBS)) { const f = path.join(dir, `stub${k++}.mjs`); fs.writeFileSync(f, code); stubFile[spec] = f; }
    const js = ts.transpileModule(fs.readFileSync(FILE, "utf8"), {
      fileName: path.basename(FILE),
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const unknown = [];
    const rewritten = js.replace(/(\bfrom\s*|\bimport\s+)(["'])([^"']+)\2/g, (m, lead, q, spec) => {
      if (!stubFile[spec]) { unknown.push(spec); return m; }
      return lead + JSON.stringify(pathToFileURL(stubFile[spec]).href);
    });
    if (unknown.length) throw new CannotRun(`${PLACE} imports the case has no stand-in for: ${unknown.join(", ")}`);
    const out = path.join(dir, "hook.mjs");
    fs.writeFileSync(out, rewritten);
    const href = pathToFileURL(out).href;
    const bad = [];
    const good = [];
    for (const scenario of SCENARIOS) {
      const r = await walk("useMcpServers", href, scenario);
      const whole = r.names === scenario.full;
      if (r.refetched && whole) good.push(scenario.label);
      else bad.push(`${PLACE} ${scenario.label}: back on the tab it made ${r.extra} new requests, list [${r.names}] (full is [${scenario.full}]), loadError ${r.error ?? "null"}`);
    }
    if (bad.length) return broken(bad.join(" | "));
    return held(`a failed load left no fresh cache entry: ${good.join("; ")} — the return visit refetched and showed the full list`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});