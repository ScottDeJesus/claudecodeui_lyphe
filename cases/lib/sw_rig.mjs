// sw_rig.mjs — runs public/sw.js in a simulated service-worker scope: its handlers, a Cache Storage held in memory, and a
// fetch answered by the case's own routes. Nothing leaves the process; no browser, no network.
import vm from "node:vm";

export const ORIGIN = "http://127.0.0.1:5184";

const keyOf = (req) => new URL(typeof req === "string" ? req : req.url, ORIGIN).href;

function cacheOver(map, fetchFn) {
  return {
    async match(req) { const r = map.get(keyOf(req)); return r ? r.clone() : undefined; },
    async matchAll(req) { if (!req) return [...map.values()].map((r) => r.clone()); const r = map.get(keyOf(req)); return r ? [r.clone()] : []; },
    async put(req, res) { map.set(keyOf(req), res.clone()); },
    async add(req) { return this.addAll([req]); },
    async addAll(reqs) {
      const got = [];
      for (const q of reqs) {
        const res = await fetchFn(q);
        if (!res.ok) throw new TypeError("addAll: " + keyOf(q) + " answered " + res.status);
        got.push([keyOf(q), res]);
      }
      for (const [k, r] of got) map.set(k, r);
    },
    async delete(req) { return map.delete(keyOf(req)); },
    async keys() { return [...map.keys()].map((u) => new Request(u)); },
  };
}

/** Cache Storage in memory: `store` is name → Map(absolute url → Response), seeded and read by the case. */
export function fakeCaches(fetchFn) {
  const store = new Map();
  const api = {
    async open(name) { if (!store.has(name)) store.set(name, new Map()); return cacheOver(store.get(name), fetchFn); },
    async has(name) { return store.has(name); },
    async delete(name) { return store.delete(name); },
    async keys() { return [...store.keys()]; },
    async match(req, opts = {}) {
      const names = opts.cacheName ? [opts.cacheName] : [...store.keys()];
      for (const n of names) { const r = store.get(n)?.get(keyOf(req)); if (r) return r.clone(); }
      return undefined;
    },
  };
  return { api, store };
}

/** Load a service worker's source; `routes(url)` answers its fetches (null → 404 text/plain). */
export function loadServiceWorker(source, routes) {
  const handlers = {};
  const fetchFn = async (input) => {
    const url = new URL(typeof input === "string" ? input : input.url, ORIGIN);
    return routes(url) ?? new Response("Not found", { status: 404, headers: { "content-type": "text/plain" } });
  };
  const caches = fakeCaches(fetchFn);
  const scope = {
    console, URL, Request, Response, Headers, Promise, setTimeout, clearTimeout,
    fetch: fetchFn, caches: caches.api,
    addEventListener: (type, fn) => (handlers[type] ??= []).push(fn),
    skipWaiting: async () => {},
    clients: { claim: async () => {}, matchAll: async () => [], openWindow: async () => null },
    registration: { scope: ORIGIN + "/", showNotification: async () => {} },
    location: new URL("/sw.js", ORIGIN),
    importScripts: () => {},
  };
  scope.self = scope;
  vm.createContext(scope);
  vm.runInContext(source, scope, { filename: "sw.js" });

  /** Fire one event; resolve once its waitUntil work and its answer have settled, plus a few ticks for unawaited puts. */
  async function dispatch(type, extra = {}) {
    const waits = [];
    let answer;
    const event = {
      type, ...extra,
      waitUntil: (p) => waits.push(Promise.resolve(p)),
      respondWith: (p) => { answer = Promise.resolve(p); },
    };
    for (const fn of handlers[type] ?? []) fn(event);
    const response = answer ? await answer : (type === "fetch" ? await fetchFn(extra.request) : undefined);
    await Promise.all(waits);
    for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 10));
    return response;
  }
  return { dispatch, caches };
}
