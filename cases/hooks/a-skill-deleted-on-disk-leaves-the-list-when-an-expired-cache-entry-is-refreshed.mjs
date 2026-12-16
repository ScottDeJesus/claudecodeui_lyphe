// protects: src/modules/skills/hooks/useProviderSkills.ts
// writes: none
//
// A skill deleted on disk must leave the skills list once the 5 minute cache entry has expired: the refresh builds its list only
// from the fresh fetches, never seeded from the expired entry (mergeSkills only adds or overwrites, it never removes).
// The case transpiles useProviderSkills.ts with the repo's typescript into its scratch folder and runs useProviderSkills under node
// on a stand-in React and a stand-in api that answers from a script, with the clock (Date.now) moved by the case.
// Two exits of the refresh are walked, each on a fresh copy of the module (its cache empty): no projects (only the global
// answer) and one project (a global and a project answer). Visit 1 of the claude tab lists two skills per scope; the server then
// loses one skill of each scope, the clock moves 6 minutes and the tab is left (codex) and revisited, twice (the second
// revisit re-seeds from the entry the first one saved).
// Held: after each revisit only the skills the server still reports are listed. BROKEN names the exit, the revisit and the
// skills that stayed. PROVIDER_SKILLS_HOOK_FILE reads another copy. Nothing outside the scratch folder is written.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { broken, held, runCase, CannotRun } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const PLACE = "src/modules/skills/hooks/useProviderSkills.ts";
const FILE = process.env.PROVIDER_SKILLS_HOOK_FILE || path.join(REPO, PLACE);
const PROJECT = { projectId: "case-project", name: "case-project", displayName: "Case Project", path: "/tmp/case-project", fullPath: "/tmp/case-project" };
const EXPIRY_STEP_MS = 6 * 60_000;
const SCENARIOS = [
  { id: "noproj", label: "no-project exit", projects: false, before: "global:gone,global:keep", after: "global:keep" },
  { id: "proj", label: "project exit", projects: true, before: "global:gone,global:keep,project:gone,project:keep", after: "global:keep,project:keep" },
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

const skillOf = (key, project) => ({ name: key, command: "/" + key, scope: project ? "project" : "user", sourcePath: "/x/" + (project ? "p/" : "g/") + key });

async function walk(hookName, href, scenario) {
  const mod = await import(`${href}?scenario=${scenario.id}`);
  const hook = mod[hookName];
  if (typeof hook !== "function") throw new CannotRun(`${PLACE} exports no ${hookName}`);
  const R = makeReact();
  globalThis.__caseReact = R;
  globalThis.window = { setTimeout, clearTimeout, confirm: () => true };
  let disk = ["keep", "gone"];
  globalThis.__caseProviders = {
    skills: async (provider, o) => {
      const project = Boolean(o?.workspacePath);
      const list = provider === "claude" ? disk.map((k) => skillOf(k, project)) : [skillOf("codex", project)];
      return { ok: true, json: async () => ({ success: true, data: { provider, skills: list } }) };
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
  const names = (out) => (out.skills || []).map((x) => (x.scope === "project" ? "project:" : "global:") + x.name).sort().join(",");
  const projects = scenario.projects ? [PROJECT] : [];
  const claude = { selectedProvider: "claude", currentProjects: projects };
  const first = await settle(claude);
  if (names(first) !== scenario.before || first.loadError) throw new CannotRun(`${scenario.label}: the first visit listed [${names(first)}] (loadError ${first.loadError ?? "null"}), not [${scenario.before}] — the stand-in does not drive the hook`);
  disk = ["keep"];
  const revisits = [];
  for (let visit = 1; visit <= 2; visit++) {
    globalThis.__caseNow += EXPIRY_STEP_MS;
    await settle({ selectedProvider: "codex", currentProjects: projects });
    const back = await settle(claude);
    revisits.push({ visit, names: names(back), error: back.loadError });
  }
  return revisits;
}

runCase(async () => {
  const require = createRequire(path.join(REPO, "package.json"));
  const ts = require("typescript");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "case-deleted-skill-"));
  const realNow = Date.now;
  globalThis.__caseNow = realNow();
  Date.now = () => globalThis.__caseNow;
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
      const revisits = await walk("useProviderSkills", href, scenario);
      for (const r of revisits) {
        if (r.names !== scenario.after) bad.push(`${PLACE} ${scenario.label}, expired revisit ${r.visit}: list [${r.names}] still holds a skill deleted on disk (the server reports [${scenario.after}])`);
      }
      if (revisits.every((r) => r.names === scenario.after)) good.push(scenario.label);
    }
    if (bad.length) return broken(bad.join(" | "));
    return held(`a skill deleted on disk left the list on both expired revisits: ${good.join("; ")}`);
  } finally {
    Date.now = realNow;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
