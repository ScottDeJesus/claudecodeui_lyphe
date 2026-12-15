// protects: src/modules/settings/hooks/useWebPush.ts
// writes: none
//
// The web-push toggle agrees with the server (card: web push toggle reads subscribed when the server refused to store the
// subscription). useWebPush's subscribe() undoes the browser's push subscription and leaves isSubscribed false when the
// key read or the subscribe POST is refused (401, 400 PUSH_SUBSCRIPTION_REQUIRED, 500); unsubscribe() keeps the browser
// subscription and isSubscribed true when the server refuses to drop its row; accepted answers turn both sides on or off.
//
// The hook's own source is transpiled with the repo's typescript and run in node under a small hook renderer (useState,
// useEffect on mount, useCallback, useRef, useMemo), with window, navigator, Notification and the api stood in as its
// parameters: the browser's pushManager holds or drops one made-up subscription, the api answers real Response objects.
// An import this case does not stand in, or a name it does not supply, is CANNOT RUN: a change to how the case finds
// the hook, never to what it checks.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

import { broken, CannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const REL = "src/modules/settings/hooks/useWebPush.ts";
const SOURCE = path.join(REPO, REL);
const KEY = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";
const tick = () => new Promise((r) => setTimeout(r, 15));
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function readApiJson(response: Response): Promise<any> {
  const data: any = await response.json();
  if (!response.ok || data.success === false) throw new Error(typeof data.error === "string" ? data.error : "Request failed (" + response.status + ")");
  return data;
}
class ServerSentenceError extends Error {}

function importedNames(clause: string): string[] {
  const names: string[] = [];
  for (const part of clause.replace(/[{}]/g, ",").split(",")) {
    const p = part.trim();
    if (!p) continue;
    const m = /([A-Za-z_$][\w$]*)$/.exec(p);
    if (m) names.push(m[1]);
  }
  return names;
}

function build(js: string, deps: Record<string, any>, globals: Record<string, any>): () => any {
  const missing: string[] = [];
  let body = js.replace(/^\s*import\s+([^;]*?)\s+from\s+["']([^"']+)["'];?/gm, (_m, clause: string, from: string) => {
    for (const n of importedNames(clause)) if (!(n in deps)) missing.push(n + " from " + from);
    return "";
  });
  body = body.replace(/^\s*import\s+["'][^"']+["'];?/gm, "");
  if (missing.length) throw new CannotRun(REL + " imports " + missing.join(", ") + ", which this case does not stand in");
  body = body.replace(/^export\s+default\s+/gm, "").replace(/^export\s+/gm, "");
  const d = Object.keys(deps);
  const g = Object.keys(globals);
  const fn = new Function(...d, ...g, body + "\nreturn useWebPush;");
  return fn(...d.map((n) => deps[n]), ...g.map((n) => globals[n]));
}

function mount(load: (react: Record<string, any>) => () => any): () => any {
  const cells: any[] = [];
  let at = 0;
  let mounted = false;
  const pending: Array<() => unknown> = [];
  const react = {
    useState(init: any) {
      const k = at++;
      if (!(k in cells)) cells[k] = typeof init === "function" ? init() : init;
      return [cells[k], (v: any) => { cells[k] = typeof v === "function" ? v(cells[k]) : v; }];
    },
    useRef(init: any) { const k = at++; if (!(k in cells)) cells[k] = { current: init }; return cells[k]; },
    useMemo(f: () => any) { at++; return f(); },
    useCallback(f: any) { at++; return f; },
    useEffect(f: () => unknown) { at++; if (!mounted) pending.push(f); },
    useLayoutEffect(f: () => unknown) { at++; if (!mounted) pending.push(f); },
  };
  const hook = load(react);
  return () => {
    at = 0;
    const out = hook();
    if (!mounted) { mounted = true; for (const f of pending.splice(0)) f(); }
    return out;
  };
}

type Plan = { start?: boolean; key: () => Response; sub: () => Response; unsub: () => Response; press: "subscribe" | "unsubscribe" };

async function scenario(js: string, plan: Plan) {
  let current: any = null;
  const errors: unknown[][] = [];
  const made = () => {
    const s: any = {
      endpoint: "https://push.invalid/athena-case",
      toJSON: () => ({ endpoint: s.endpoint, keys: { p256dh: "athena-p256dh", auth: "athena-auth" } }),
      unsubscribe: async () => { if (current === s) current = null; return true; },
    };
    return s;
  };
  if (plan.start) current = made();
  const registration = { pushManager: { subscribe: async () => { current = made(); return current; }, getSubscription: async () => current } };
  const Notification = { permission: "granted", requestPermission: async () => "granted" };
  const navigator = { serviceWorker: { ready: Promise.resolve(registration) } };
  const window = { Notification, atob: (s: string) => globalThis.atob(s) };
  const quiet = { ...console, error: (...a: unknown[]) => { errors.push(a); }, warn: () => {}, log: () => {}, info: () => {} };
  const api = { settings: { push: { vapidPublicKey: async () => plan.key(), subscribe: async () => plan.sub(), unsubscribe: async () => plan.unsub() } } };
  const render = mount((react) => build(js, { ...react, api, readApiJson, ServerSentenceError, useTranslation: () => ({ t: (k: string) => k }) }, { window, navigator, Notification, console: quiet }));
  render();
  await tick();
  render();
  const out = render();
  try { await out[plan.press](); } catch (e) { errors.push([e]); }
  await tick();
  const after = render();
  for (const e of errors) for (const x of e) if (x instanceof ReferenceError) throw new CannotRun(REL + ": " + x.message + ", a name this case does not supply");
  return { on: after.isSubscribed, holds: current !== null };
}

runCase(async () => {
  let src: string;
  try { src = await readFile(SOURCE, "utf8"); } catch { return broken(REL + " is not on disk"); }
  const js = ts.transpileModule(src, { fileName: "useWebPush.ts", compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const okKey = () => answer(200, { publicKey: KEY });
  const ok = () => answer(200, { success: true });
  const plans: Array<[string, Plan, { on: boolean; holds: boolean }]> = [
    ["subscribe POST refused 401", { key: okKey, sub: () => answer(401, { error: "Unauthorized" }), unsub: ok, press: "subscribe" }, { on: false, holds: false }],
    ["subscribe POST refused 400 PUSH_SUBSCRIPTION_REQUIRED", { key: okKey, sub: () => answer(400, { success: false, error: "PUSH_SUBSCRIPTION_REQUIRED" }), unsub: ok, press: "subscribe" }, { on: false, holds: false }],
    ["subscribe POST refused 500", { key: okKey, sub: () => answer(500, { error: "boom" }), unsub: ok, press: "subscribe" }, { on: false, holds: false }],
    ["vapid key read refused 401", { key: () => answer(401, { error: "Unauthorized" }), sub: ok, unsub: ok, press: "subscribe" }, { on: false, holds: false }],
    ["subscribe accepted", { key: okKey, sub: ok, unsub: ok, press: "subscribe" }, { on: true, holds: true }],
    ["unsubscribe POST refused 500", { start: true, key: okKey, sub: ok, unsub: () => answer(500, { error: "boom" }), press: "unsubscribe" }, { on: true, holds: true }],
    ["unsubscribe accepted", { start: true, key: okKey, sub: ok, unsub: ok, press: "unsubscribe" }, { on: false, holds: false }],
  ];
  const wrong: string[] = [];
  const saw: string[] = [];
  for (const [label, plan, want] of plans) {
    const r = await scenario(js, plan);
    const line = label + " -> isSubscribed=" + r.on + ", browser subscription=" + (r.holds ? "kept" : "gone");
    if (r.on !== want.on || r.holds !== want.holds) wrong.push(line + " (want isSubscribed=" + want.on + ", browser " + (want.holds ? "kept" : "gone") + ")");
    else saw.push(line);
  }
  return wrong.length ? broken(REL + ": " + wrong.join("; ")) : held(REL + ": " + saw.join("; "));
});
