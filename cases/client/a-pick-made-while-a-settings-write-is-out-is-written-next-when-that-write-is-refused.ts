// protects: src/modules/settings/hooks/useCpuLimit.ts, src/modules/settings/hooks/useWeeklyStop.ts, src/modules/settings/hooks/useBugBoardSettings.ts, src/modules/settings/hooks/useCrewSwitch.ts
// writes: none
//
// A PICK MADE WHILE A SETTINGS WRITE IS OUT IS WRITTEN NEXT WHEN THAT WRITE IS REFUSED. Each of the four settings hooks
// promises in its type doc that "a pick while a write is in flight is folded into the next write rather than dropped".
// The case loads each real hook under node, calls it once through a stand-in React dispatcher (the setter's write loop
// lives on refs, so one call holds the whole loop), and answers every fetch itself: each PUT is refused (400) after
// 40 ms, each GET answers 503. Pick A, then pick B while A is still out. Held when, for every hook, A's PUT is followed
// by a re-read (GET of the same path) and then a second PUT carrying B. Nothing leaves this process.
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const HOOKS = path.join(REPO, "src/modules/settings/hooks");
const requireFromRepo = createRequire(path.join(REPO, "package.json"));
const firstLine = (e: unknown): string => String((e as Error)?.message ?? e).split("\n")[0];
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const PUT_DELAY_MS = 40;
const LOOP_LIMIT_MS = 5000;

type Call = { method: string; url: string; body: string };
type Place = { file: string; hook: string; setter: string; path: string; a: unknown; b: unknown; field: string };

const PLACES: Place[] = [
  { file: "useCpuLimit.ts", hook: "useCpuLimit", setter: "setLimit", path: "/api/settings/cpu-limit", a: 25, b: 50, field: "percent" },
  { file: "useWeeklyStop.ts", hook: "useWeeklyStop", setter: "setPercent", path: "/api/settings/weekly-stop", a: 60, b: 70, field: "percent" },
  { file: "useBugBoardSettings.ts", hook: "useBugBoardSettings", setter: "setAgeDays", path: "/api/kanban-dispatch/settings", a: 3, b: 5, field: "ageDays" },
  { file: "useCrewSwitch.ts", hook: "useCrewSwitch", setter: "setBy", path: "/api/settings/pipeline-crew", a: "script", b: "odysseus", field: "by" },
];

const calls: Call[] = [];

/** The value a WebSocketProvider would give: no socket, and a subscribe that never calls back. */
const SOCKET_STAND_IN = { ws: null, isConnected: false, sendMessage: () => {}, hasQueuedSend: () => false, subscribe: () => () => {} };

function standIns(): void {
  const g = globalThis as any;
  const store = new Map<string, string>();
  if (g.window === undefined) g.window = g;
  if (typeof g.addEventListener !== "function") g.addEventListener = () => {};
  if (typeof g.removeEventListener !== "function") g.removeEventListener = () => {};
  if (g.document === undefined) g.document = { visibilityState: "visible", addEventListener: () => {}, removeEventListener: () => {} };
  g.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => store.clear(),
    key: () => null,
    get length() { return store.size; },
  };
  g.fetch = async (input: any, init: any = {}) => {
    const url = typeof input === "string" ? input : String(input?.url ?? input);
    const method = String(init?.method ?? input?.method ?? "GET").toUpperCase();
    calls.push({ method, url, body: typeof init?.body === "string" ? init.body : "" });
    const headers = { "content-type": "application/json" };
    if (method === "GET") return new Response(JSON.stringify({ error: "the case answers every read 503" }), { status: 503, headers });
    await sleep(PUT_DELAY_MS);
    return new Response(JSON.stringify({ error: "the case refuses every write" }), { status: 400, headers });
  };
}

/** A dispatcher that runs a hook once as a plain function: state boxes, refs, callbacks as given, no effects. */
function stubDispatcher() {
  return {
    useState: (init: unknown) => {
      const box = { v: typeof init === "function" ? (init as () => unknown)() : init };
      return [box.v, (u: unknown) => { box.v = typeof u === "function" ? (u as (x: unknown) => unknown)(box.v) : u; }];
    },
    useRef: (init: unknown) => ({ current: init }),
    useCallback: (fn: unknown) => fn,
    useMemo: (fn: () => unknown) => fn(),
    useEffect: () => {},
    useLayoutEffect: () => {},
    useInsertionEffect: () => {},
    // A hook that rides the socket (useServerFrame → useWebSocket) mounts here with no provider above it; the app's
    // WebSocketProvider is stood in for by a socket whose subscribe hears nothing, so the hook loads and the write loop runs.
    useContext: (c: any) => c?._currentValue ?? SOCKET_STAND_IN,
    useReducer: (r: unknown, init: unknown) => [init, () => {}],
    useDebugValue: () => {},
    useId: () => ":case:",
  };
}

function bodyField(body: string, field: string): unknown {
  try { return JSON.parse(body)?.[field]; } catch { return undefined; }
}

runCase(async () => {
  standIns();
  let React: any;
  try { React = requireFromRepo("react"); } catch (e) { return cannotRun("react would not load from the repo: " + firstLine(e)); }
  const holder = React.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED?.ReactCurrentDispatcher;
  if (!holder) return cannotRun("this React has no ReactCurrentDispatcher to stand a dispatcher in");
  const wrong: string[] = [];
  const seen: string[] = [];
  for (const place of PLACES) {
    let mod: any;
    try { mod = await import(pathToFileURL(path.join(HOOKS, place.file)).href); }
    catch (e) { return cannotRun(place.file + " would not load: " + firstLine(e)); }
    if (typeof mod[place.hook] !== "function") return cannotRun(place.file + " exports no " + place.hook);
    const before = holder.current;
    holder.current = stubDispatcher();
    let handle: any;
    try { handle = mod[place.hook](); } finally { holder.current = before; }
    const set = handle?.[place.setter];
    if (typeof set !== "function") return cannotRun(place.hook + " hands back no " + place.setter);
    calls.length = 0;
    const first = set(place.a);
    await sleep(5);
    await set(place.b);
    const ended = await Promise.race([Promise.resolve(first).then(() => true), sleep(LOOP_LIMIT_MS).then(() => false)]);
    if (!ended) return cannotRun(place.hook + "." + place.setter + "'s write loop did not end within " + LOOP_LIMIT_MS + " ms");
    const mine = calls.filter((c) => c.url.includes(place.path));
    const puts = mine.filter((c) => c.method !== "GET");
    if (puts.length === 0) return cannotRun(place.hook + "." + place.setter + "(" + JSON.stringify(place.a) + ") sent no write to " + place.path + " through fetch");
    const order = mine.map((c) => c.method).join(",");
    const secondPut = mine.findIndex((c, i) => c.method !== "GET" && i > mine.indexOf(puts[0]));
    const reread = secondPut > 0 && mine.slice(mine.indexOf(puts[0]) + 1, secondPut).some((c) => c.method === "GET");
    const carried = puts.length >= 2 ? bodyField(puts[1].body, place.field) : undefined;
    if (puts.length < 2) {
      wrong.push(place.file + " (" + place.setter + "): 1 write for picks " + JSON.stringify(place.a) + " then " + JSON.stringify(place.b) + ", the refused write dropped the waiting pick [" + order + "]");
    } else if (carried !== place.b) {
      wrong.push(place.file + " (" + place.setter + "): the second write carried " + place.field + "=" + JSON.stringify(carried) + ", not the waiting pick " + JSON.stringify(place.b) + " [" + order + "]");
    } else if (!reread) {
      wrong.push(place.file + " (" + place.setter + "): the waiting pick was written but the refused write's re-read of the file was gone [" + order + "]");
    } else {
      seen.push(place.hook + " " + order);
    }
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("every hook wrote the waiting pick after the refused write and re-read the file between: " + seen.join("; "));
});