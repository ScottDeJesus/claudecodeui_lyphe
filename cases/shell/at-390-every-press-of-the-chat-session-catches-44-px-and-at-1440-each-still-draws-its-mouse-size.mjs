// protects: src/modules/chat/transcript/shapes/InlineMarks.tsx, src/modules/chat/transcript/MessageComponent.tsx, src/modules/chat/transcript/MessageCopyControl.tsx, src/modules/chat/transcript/CollapsibleUserText.tsx, src/modules/chat/composer/ChatComposer.tsx
// writes: none
//
// The session screen's presses catch a finger (card "Some tap targets on the session screen are too small to press reliably
// on a phone"). Real chats are opened at 390x844 (a touch variant) and 1440x900; each press is MEASURED BY HIT TEST: from its
// centre the case walks out along x and y until elementFromPoint lands on something that is neither the press nor inside it,
// so a ::before catch counts and a neighbour drawn over it is subtracted, as for a finger. At 390 every press must catch
// 44x44 (43.5, less the half pixel a layout may round away), and the file chip's catch grows, never its line: the chip's paragraph
// keeps the line-height and the chip the font size and padding it has at 1440. At 1440 no chip lays a catch and the message
// buttons still draw their mouse size (under 30 px tall). Nothing is pressed; no model is called.

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { webWalk } from "../lib/web_walk.mjs";

// Chats on the operator's disk that hold the shapes: 63002600 a long operator turn, Edit / Fork / Copy and the copy-format
// picker; 7e92dd75 and 64731ec3 paths written in running text (file chips).
const SESSIONS = ["63002600-966e-4c96-880f-d91716fb074d", "7e92dd75-509e-43fb-b4c1-74414516bd4f", "64731ec3-4ba8-4a75-bcc7-6346dd478043"];
const FINGER = 43.5;
const MOUSE_MAX_H = 30;
const PLACES = {
  chip: "InlineMarks.tsx (file chip)", edit: "MessageComponent.tsx (Edit and resend)", fork: "MessageComponent.tsx (Fork from here)",
  copy: "MessageCopyControl.tsx (Copy message)", format: "MessageCopyControl.tsx (Select copy format)",
  more: "CollapsibleUserText.tsx (Show more)", field: "ChatComposer.tsx (message field)", attach: "ChatComposer.tsx (Attach)",
  voice: "ChatComposer.tsx (Voice)", send: "ChatComposer.tsx (Send)",
};
const MESSAGE_KINDS = ["chip", "edit", "fork", "copy", "format", "more"];

// Runs in the page: finds each press, scrolls it to the middle, and hit-tests its catch; scrolls the transcript up for any
// press not yet drawn.
const inPage = async (sid) => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const label = (b) => ((b.getAttribute("aria-label") || "") + " " + (b.getAttribute("title") || "")).trim();
  const inComposer = (el) => Boolean(el.closest("form") && el.closest("form").querySelector("textarea"));
  const buttons = (sel) => [...document.querySelectorAll(sel || "button")];
  const kinds = {
    chip: () => [...document.querySelectorAll("[data-file-chip]")],
    edit: () => buttons().filter((b) => !inComposer(b) && !b.closest("[data-file-chip]") && /^edit/i.test(label(b))),
    fork: () => buttons().filter((b) => !inComposer(b) && !b.closest("[data-file-chip]") && /^fork/i.test(label(b))),
    copy: () => buttons().filter((b) => /^(copy( message)?|copied)\b/i.test(label(b)) && !/format/i.test(label(b))),
    format: () => buttons().filter((b) => /select copy format/i.test(label(b))),
    more: () => buttons("button[aria-expanded]").filter((b) => /show (more|less)/i.test(b.textContent || "")),
    field: () => [...document.querySelectorAll("form textarea")],
    attach: () => buttons("form button").filter((b) => /attach/i.test(label(b))),
    voice: () => buttons("form button").filter((b) => /voice|micro|dictat/i.test(label(b))),
    send: () => buttons("form button").filter((b) => /^send\b/i.test(label(b)) || b.type === "submit"),
  };
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; };
  const desc = (n) => (n ? (n.tagName.toLowerCase() + (n.getAttribute("aria-label") ? "[" + n.getAttribute("aria-label") + "]" : "") + (typeof n.className === "string" && n.className ? "." + n.className.split(" ").slice(0, 2).join(".") : "")).slice(0, 70) : "nothing");
  const catchOf = async (el) => {
    el.scrollIntoView({ block: "center", inline: "nearest" });
    await sleep(120);
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const mine = (n) => Boolean(n) && (n === el || el.contains(n));
    const hit = document.elementFromPoint(cx, cy);
    if (!mine(hit)) return { w: 0, h: 0, drawnW: Math.round(r.width), drawnH: Math.round(r.height), over: desc(hit) };
    const reach = (dx, dy) => { let k = 0; while (k < 90 && mine(document.elementFromPoint(cx + dx * (k + 1), cy + dy * (k + 1)))) k++; return k; };
    const svg = el.querySelector("svg");
    return { w: reach(-1, 0) + reach(1, 0) + 1, h: reach(0, -1) + reach(0, 1) + 1, drawnW: Math.round(r.width), drawnH: Math.round(r.height), icon: svg ? Math.round(svg.getBoundingClientRect().width) : null, lineH: Math.round(Math.max(...[...el.getClientRects()].map((q) => q.height))), paraLH: getComputedStyle(el.parentElement).lineHeight, font: getComputedStyle(el).fontSize + "/" + getComputedStyle(el).paddingTop, catchAtMouse: getComputedStyle(el, "::before").position };
  };
  const scroller = () => [...document.querySelectorAll("*")].filter((n) => n.scrollHeight > n.clientHeight + 200 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)).sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
  for (let waited = 0; waited < 20000 && !(document.querySelector("form textarea") && document.querySelector(".chat-message")); waited += 250) await sleep(250);
  await sleep(800);
  // A disabled button takes no press (index.css no longer forces pointer-events on buttons), and Send is disabled over an empty field,
  // where a hit test lands on its row: Send is judged with a word in the field, which sends nothing.
  const field = document.querySelector("form textarea");
  if (field) {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(field, "x");
    field.dispatchEvent(new Event("input", { bubbles: true }));
    await sleep(300);
  }
  const out = {};
  for (let pass = 0; pass < 8; pass++) {
    for (const [kind, find] of Object.entries(kinds)) {
      if (out[kind]) continue;
      const els = find().filter(shown).slice(0, 2);
      if (els.length) { out[kind] = []; for (const el of els) out[kind].push(await catchOf(el)); }
    }
    if (Object.keys(kinds).every((k) => out[k])) break;
    const s = scroller();
    if (!s) break;
    s.scrollTop = Math.max(0, s.scrollTop - 1500);
    await sleep(700);
  }
  return { probe: "tap-session", sid, width: innerWidth, height: innerHeight, coarse: matchMedia("(pointer: coarse)").matches, out };
};
const measure = (sid) => "async ({page}) => page.evaluate(" + inPage.toString() + ", " + JSON.stringify(sid) + ")";

const walk = {
  app: "cloudcli",
  sizes: ["phone", "desktop"],
  steps: SESSIONS.flatMap((sid, i) => [{ go: "/session/" + sid }, { wait: 3000 }, { step: "measure-" + i, run: measure(sid) }]),
};

function collect(value, into) {
  if (value === null || typeof value !== "object") return into;
  if (value.probe === "tap-session") { into.push(value); return into; }
  for (const inner of Object.values(value)) collect(inner, into);
  return into;
}

runCase(async () => {
  const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), timeoutMs: 280000 });
  const readings = [];
  for (const line of String(ran.stdout).split("\n")) { try { collect(JSON.parse(line), readings); } catch { continue; } }
  const seen = new Map(readings.map((r) => [r.width + "x" + r.height + ":" + r.sid, r])); // a reading the report names twice counts once
  const at = (w, h) => [...seen.values()].filter((r) => r.width === w && r.height === h);
  const phone = at(390, 844), desk = at(1440, 900);
  if (!phone.length || !desk.length) return cannotRun("the walk gave no reading at 390x844 and 1440x900 (got " + [...new Set(readings.map((r) => r.width + "x" + r.height))].join(",") + ", exit " + ran.status + "): " + (String(ran.stdout) + String(ran.stderr)).trim().split("\n").slice(-2).join(" ").slice(0, 300));
  if (!phone.some((r) => r.coarse)) return cannotRun("the 390x844 variant is not a touch variant (pointer: coarse false): the finger catch cannot be judged");
  const first = (rs, kind) => { for (const r of rs) if (r.out[kind]) return r.out[kind]; return null; };
  const fails = [], unseen = [];
  for (const kind of Object.keys(PLACES)) {
    const got = first(phone, kind);
    if (!got) { if (kind !== "voice") unseen.push(PLACES[kind]); continue; }
    const worst = got.reduce((a, b) => (Math.min(a.w, a.h) <= Math.min(b.w, b.h) ? a : b));
    if (worst.w < FINGER || worst.h < FINGER) fails.push(PLACES[kind] + " catches " + worst.w + "x" + worst.h + " at 390" + (worst.over ? " (drawn over by " + worst.over + ")" : ""));
    if (kind === "chip") { const m = first(desk, "chip"); if (m && (got[0].paraLH !== m[0].paraLH || got[0].font !== m[0].font)) fails.push(PLACES.chip + " raised its line at 390: line-height " + got[0].paraLH + " vs " + m[0].paraLH + " at 1440, font/padding " + got[0].font + " vs " + m[0].font); }
  }
  for (const kind of MESSAGE_KINDS) {
    const got = first(desk, kind);
    if (!got) continue;
    if (kind === "chip") { if (got.some((g) => g.catchAtMouse === "absolute")) fails.push(PLACES.chip + " lays a catch at 1440, under a mouse"); continue; }
    const tall = got.find((g) => g.drawnH >= MOUSE_MAX_H);
    if (tall) fails.push(PLACES[kind] + " draws " + tall.drawnW + "x" + tall.drawnH + " at 1440, past its mouse size");
  }
  if (fails.length) return broken(fails.join("; ") + (unseen.length ? "; not on screen: " + unseen.join(", ") : ""));
  if (unseen.length) return cannotRun("no failing press, but not on screen in " + SESSIONS.length + " chats: " + unseen.join(", "));
  return held("at 390 every press catches 44x44 with nothing over it and the chip's line is not raised; at 1440 no chip lays a catch and the message buttons draw under 30 px");
});
