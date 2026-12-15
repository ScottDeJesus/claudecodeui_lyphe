// protects: src/modules/settings/Settings.tsx, src/modules/settings/hooks/useWebPush.ts
// writes: none
//
// The Settings screen's web-push handlers (handleEnablePush, handleDisablePush in Settings.tsx) record channels.webPush only
// for what the server accepted: after useWebPush's subscribe() was refused they never set webPush true, after its
// unsubscribe() was refused they never set webPush false. The recorded leaf is what the settings autosave writes back to
// the server, so a handler that flips it on a refusal makes the stored channel disagree with the stored subscription row.
//
// The real hook (useWebPush.ts, transpiled with the repo's typescript) runs in node under a small hook renderer with the
// browser and the api stood in (real Response objects); the handler's body is cut from Settings.tsx and run with the hook's
// own subscribe/unsubscribe as pushSubscribe/pushUnsubscribe and a recorder for setNotificationPreferences. A name the
// handler or the hook reads that this case does not supply is CANNOT RUN: a change to how the case finds them.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

import { broken, CannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const HOOK = "src/modules/settings/hooks/useWebPush.ts";
const SETTINGS = "src/modules/settings/Settings.tsx";
const KEY = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";
const tick = () => new Promise((r) => setTimeout(r, 15));
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const tsjs = (src: string, fileName: string) => ts.transpileModule(src, { fileName, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.Preserve } }).outputText;

async function readApiJson(response: Response): Promise<any> {
  const data: any = await response.json();
  if (!response.ok || data.success === false) throw new Error(typeof data.error === "string" ? data.error : "Request failed (" + response.status + ")");
  return data;
}

function blockAt(text: string, from: number): string {
  const open = text.indexOf("{", from);
  if (open < 0) return "";
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}") { depth--; if (depth === 0) return text.slice(open + 1, i); }
  }
  return text.slice(open + 1);
}

function buildHook(js: string, deps: Record<string, any>, globals: Record<string, any>): () => any {
  const missing: string[] = [];
  let body = js.replace(/^\s*import\s+([^;]*?)\s+from\s+["']([^"']+)["'];?/gm, (_m, clause: string, from: string) => {
    for (const part of clause.replace(/[{}]/g, ",").split(",")) {
      const m = /([A-Za-z_$][\w$]*)$/.exec(part.trim());
      if (m && !(m[1] in deps)) missing.push(m[1] + " from " + from);
    }
    return "";
  });
  if (missing.length) throw new CannotRun(HOOK + " imports " + missing.join(", ") + ", which this case does not stand in");
  body = body.replace(/^\s*import\s+["'][^"']+["'];?/gm, "").replace(/^export\s+default\s+/gm, "").replace(/^export\s+/gm, "");
  const d = Object.keys(deps);
  const g = Object.keys(globals);
  return new Function(...d, ...g, body + "\nreturn useWebPush;")(...d.map((n) => deps[n]), ...g.map((n) => globals[n]));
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
  return () => { at = 0; const out = hook(); if (!mounted) { mounted = true; for (const f of pending.splice(0)) f(); } return out; };
}

const HANDLER_NAMES = ["pushSubscribe", "pushUnsubscribe", "setNotificationPreferences", "notificationPreferences", "isPushSubscribed", "api", "readApiJson", "console"];

async function scenario(hookJs: string, handlerJs: string, plan: { start: boolean; sub: () => Response; unsub: () => Response }) {
  let current: any = null;
  const errors: unknown[][] = [];
  const made = () => {
    const s: any = { endpoint: "https://push.invalid/athena-case", toJSON: () => ({ endpoint: s.endpoint, keys: { p256dh: "athena-p256dh", auth: "athena-auth" } }), unsubscribe: async () => { if (current === s) current = null; return true; } };
    return s;
  };
  if (plan.start) current = made();
  const registration = { pushManager: { subscribe: async () => { current = made(); return current; }, getSubscription: async () => current } };
  const Notification = { permission: "granted", requestPermission: async () => "granted" };
  const navigator = { serviceWorker: { ready: Promise.resolve(registration) } };
  const window = { Notification, atob: (s: string) => globalThis.atob(s) };
  const quiet = { ...console, error: (...a: unknown[]) => { errors.push(a); }, warn: () => {}, log: () => {}, info: () => {} };
  const api = { settings: { push: { vapidPublicKey: async () => answer(200, { publicKey: KEY }), subscribe: async () => plan.sub(), unsubscribe: async () => plan.unsub() } } };
  const render = mount((react) => buildHook(hookJs, { ...react, api, readApiJson, ServerSentenceError: class extends Error {}, useTranslation: () => ({ t: (k: string) => k }) }, { window, navigator, Notification, console: quiet }));
  render();
  await tick();
  const hook = render();
  const prefs = { channels: { inApp: true, webPush: plan.start } };
  const written: boolean[] = [];
  const args: Record<string, any> = {
    pushSubscribe: hook.subscribe, pushUnsubscribe: hook.unsubscribe,
    setNotificationPreferences: (v: any) => { const p = typeof v === "function" ? v(prefs) : v; written.push(p?.channels?.webPush); },
    notificationPreferences: prefs, isPushSubscribed: hook.isSubscribed, api, readApiJson, console: quiet,
  };
  const handler = new Function(...HANDLER_NAMES, handlerJs + "\nreturn __h;")(...HANDLER_NAMES.map((n) => args[n]));
  try { await handler(); } catch (e) { errors.push([e]); }
  await tick();
  for (const e of errors) for (const x of e) if (x instanceof ReferenceError) throw new CannotRun(x.message + ", a name this case does not supply");
  return written;
}

runCase(async () => {
  let hookSrc: string;
  let settingsSrc: string;
  try { hookSrc = await readFile(path.join(REPO, HOOK), "utf8"); } catch { return broken(HOOK + " is not on disk"); }
  try { settingsSrc = await readFile(path.join(REPO, SETTINGS), "utf8"); } catch { return broken(SETTINGS + " is not on disk"); }
  const hookJs = tsjs(hookSrc, "useWebPush.ts");
  const handlerOf = (name: string) => {
    const at = settingsSrc.indexOf("const " + name + " =");
    if (at < 0) throw new CannotRun(SETTINGS + " holds no const " + name + " where this case looks for it");
    return tsjs("async function __h() {\n" + blockAt(settingsSrc, settingsSrc.indexOf("=>", at)) + "\n}\n", "h.ts");
  };
  const enable = handlerOf("handleEnablePush");
  const disable = handlerOf("handleDisablePush");
  const ok = () => answer(200, { success: true });
  const plans: Array<[string, string, { start: boolean; sub: () => Response; unsub: () => Response }, (w: boolean[]) => boolean, string]> = [
    ["enable with the subscribe POST refused 500", enable, { start: false, sub: () => answer(500, { error: "boom" }), unsub: ok }, (w) => !w.includes(true), "no webPush:true recorded"],
    ["enable with the subscribe POST refused 401", enable, { start: false, sub: () => answer(401, { error: "Unauthorized" }), unsub: ok }, (w) => !w.includes(true), "no webPush:true recorded"],
    ["disable with the unsubscribe POST refused 500", disable, { start: true, sub: ok, unsub: () => answer(500, { error: "boom" }) }, (w) => !w.includes(false), "no webPush:false recorded"],
    ["enable accepted", enable, { start: false, sub: ok, unsub: ok }, (w) => !w.includes(false), "webPush never recorded false"],
    ["disable accepted", disable, { start: true, sub: ok, unsub: ok }, (w) => !w.includes(true), "webPush never recorded true"],
  ];
  const wrong: string[] = [];
  const saw: string[] = [];
  for (const [label, js, plan, good, want] of plans) {
    const w = await scenario(hookJs, js, plan);
    const line = label + " -> recorded webPush " + (w.length ? JSON.stringify(w) : "nothing");
    if (!good(w)) wrong.push(line + " (want " + want + ")");
    else saw.push(line);
  }
  return wrong.length ? broken(SETTINGS + ": " + wrong.join("; ")) : held(SETTINGS + ": " + saw.join("; "));
});
