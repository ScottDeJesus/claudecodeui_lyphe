// gina_walk.mjs — what the Gina face's shell cases share: the way to its tab, the lane's three reads and three acts answered
// here (so a case never leans on the Daybook's own notes, and nothing is ever written upstream), and an EventSource the case
// drives by hand for the lane's feed (a frame, a drop and the browser's own re-dial).
//
// Usage (cases/shell/<name>.mjs):
//   import { openCerberus, routeLane, stubFeed, waitingNote, isGinaRequest, until } from "../lib/gina_walk.mjs";
//   const lane = { notes: [waitingNote(7001, "words")], reads: [], posted: [], answer: null };
//   await routeLane(page, lane); await stubFeed(page);
//
// Wire shapes are src/shared/daybook-feedback-types.ts's. Ids here (7001 up) are never the scaffold's own fakes' (27 to 41).

import { openCerberus } from "./scheduling_report.mjs";
export { openCerberus };

export const WAIT_MS = 30000;
const LIST = /\/api\/daybook-feedback\/notes(\?|$)/;
const ONE = /\/api\/daybook-feedback\/notes\/(\d+)(\?|$)/;
const ACT = /\/api\/daybook-feedback\/notes\/(\d+)\/(bug|feature|aside)$/;
const FEEDPATH = /\/api\/daybook-feedback\/feed/;

export const isGinaRequest = (url) => new URL(url).pathname.startsWith("/api/daybook-feedback/");
const reply = (status, body) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
const minutesAgo = (n) => new Date(Date.now() - n * 60000).toISOString();

/** One waiting note as the lane answers it. */
export function waitingNote(id, words, minutes = 30, context = { scope: "period", period_end: "2026-12-19", view: "all", layout: "table", width: 1440 }) {
  return { id, sent_at: minutesAgo(minutes), email: "gina@example.com", door: "tailnet", words, context, outcome: null };
}

/** The note decided, as the lane would hold it after an outcome row. */
export function decide(note, act, extra = {}) {
  note.outcome = { act, ref: act === "aside" ? null : "900", title: act === "aside" ? null : "Case title", note: null, by: "scott", at: new Date().toISOString(), ...extra };
}

/**
 * Answers the lane's reads and acts from `lane`: { notes, reads: [{at, state}], posted: [{at, id, kind, body}], answer }.
 * `answer(kind, id, body, n)` may return { status, body, delay }; without it an act answers 201 and the note is decided.
 */
export async function routeLane(page, lane) {
  await page.route(ACT, async (route) => {
    const [, id, kind] = new URL(route.request().url()).pathname.match(/notes\/(\d+)\/(\w+)$/);
    let body = null;
    try { body = JSON.parse(route.request().postData() || "null"); } catch { body = null; }
    lane.posted.push({ at: Date.now(), id: Number(id), kind, body });
    const a = lane.answer?.(kind, Number(id), body, lane.posted.length) ?? null;
    if (a?.delay) await new Promise((r) => setTimeout(r, a.delay));
    if (a) return route.fulfill(reply(a.status, a.body));
    const note = lane.notes.find((n) => n.id === Number(id));
    if (note) decide(note, kind, { title: body?.title ?? null });
    return route.fulfill(reply(201, { outcome: note?.outcome ?? null }));
  });
  await page.route(ONE, (route) => {
    const id = Number(new URL(route.request().url()).pathname.split("/").pop());
    const note = lane.notes.find((n) => n.id === id);
    return route.fulfill(note ? reply(200, note) : reply(404, { error: "no such note" }));
  });
  await page.route(LIST, (route) => {
    const state = new URL(route.request().url()).searchParams.get("state") ?? "waiting";
    lane.reads.push({ at: Date.now(), state });
    const all = [...lane.notes].sort((a, b) => Date.parse(b.sent_at) - Date.parse(a.sent_at));
    const shown = state === "all" ? all : all.filter((n) => n.outcome === null);
    return route.fulfill(reply(200, { notes: shown, waiting: all.filter((n) => n.outcome === null).length }));
  });
}

/** Replaces EventSource for the lane's feed only: other feeds stay native. window.__ginaFeeds holds each one made. */
export async function stubFeed(page) {
  await page.evaluate(() => {
    const Native = window.EventSource;
    const feeds = (window.__ginaFeeds = []);
    class Stub {
      constructor(url) {
        this.url = String(url); this.readyState = 0; this.L = {}; this.onopen = null; this.onerror = null; this.onmessage = null;
        feeds.push(this);
        setTimeout(() => this.__open(), 20);
      }
      addEventListener(t, f) { (this.L[t] ||= []).push(f); }
      removeEventListener(t, f) { this.L[t] = (this.L[t] || []).filter((x) => x !== f); }
      __fire(t, ev) { const h = this["on" + t]; if (typeof h === "function") h.call(this, ev); for (const f of this.L[t] || []) f.call(this, ev); }
      __open() { if (this.readyState === 2) return; this.readyState = 1; this.__fire("open", new Event("open")); }
      __emit(type, data) { if (this.readyState !== 1) return; this.__fire(type, new MessageEvent(type, { data: JSON.stringify(data) })); }
      __drop() { if (this.readyState === 2) return; this.readyState = 0; this.__fire("error", new Event("error")); setTimeout(() => this.__open(), 60); }
      close() { this.readyState = 2; }
    }
    window.EventSource = function (url, opts) { return /\/api\/daybook-feedback\/feed/.test(String(url)) ? new Stub(url) : new Native(url, opts); };
    window.EventSource.prototype = Native.prototype;
    Object.assign(window.EventSource, { CONNECTING: 0, OPEN: 1, CLOSED: 2 });
  });
}
export const feedsMade = (page) => page.evaluate(() => (window.__ginaFeeds || []).length);
export const feedsLive = (page) => page.evaluate(() => (window.__ginaFeeds || []).filter((f) => f.readyState !== 2).length);
export const feedUrls = (page) => page.evaluate(() => (window.__ginaFeeds || []).map((f) => f.url));
export const emit = (page, type, data) => page.evaluate(([t, d]) => { const f = (window.__ginaFeeds || []).filter((x) => x.readyState === 1).pop(); if (f) f.__emit(t, d); return Boolean(f); }, [type, data]);
export const drop = (page) => page.evaluate(() => { const f = (window.__ginaFeeds || []).filter((x) => x.readyState === 1).pop(); if (f) f.__drop(); return Boolean(f); });

export const ginaTab = (page) => page.getByRole("tab", { name: "Gina", exact: true });
export const row = (page, id) => page.locator(`[data-gina-row="${id}"]`);

/** Polls `check` (sync or async) until it is true or `ms` pass. */
export async function until(page, check, ms = WAIT_MS) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await check()) return true; await page.waitForTimeout(150); }
  return Boolean(await check());
}

/** Opens a note's sheet from its row; answers its locator. */
export async function openNote(page, id) {
  const r = row(page, id);
  await r.waitFor({ timeout: WAIT_MS });
  const inner = r.locator("button, [role=button]");
  await ((await inner.count()) > 0 ? inner.first() : r).click({ timeout: WAIT_MS });
  const sheet = page.locator(`[data-gina-sheet="${id}"]`);
  await sheet.waitFor({ timeout: WAIT_MS });
  return sheet;
}