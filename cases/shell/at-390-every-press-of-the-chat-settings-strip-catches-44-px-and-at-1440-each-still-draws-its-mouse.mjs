// protects: src/modules/chat/composer/ChatComposer.tsx, src/modules/chat/composer/ComposerModelMenu.tsx, src/modules/chat/composer/ComposerDeepSeekSwitch.tsx, src/modules/chat/composer/TokenUsageSummary.tsx, src/modules/chat/transcript/ChatExportMenu.tsx, src/modules/chat/composer/ComposerPermissionMenu.tsx, src/modules/project-workspace/WorkspaceHeader.tsx, src/shared/ui/fingerCatch.ts
// writes: none
//
// The chat's settings strip (data-chat-settings, behind the core's press) catches a finger (card "Chat settings buttons are too small
// to tap reliably on a phone"). The older session-press case measures a chat as it opens, and the strip is closed then, so this one
// presses the core, as a finger does, and measures what stands open. Each press is MEASURED BY HIT TEST: from its centre the case walks
// out along x and y until elementFromPoint lands on something that is neither the press nor inside it, so a ::before catch counts and a
// neighbour drawn over it is subtracted. At 390 (a touch variant) every press in the strip must catch 44x44 (43.5, less the half pixel
// a layout may round away) while it keeps its 32 px drawing; the edit-mode pill stands in the strip only from 640 px, so it is
// measured with the same touch context made 700 wide. At 1440 each press is still drawn 32 px tall and lays no catch. The workspace
// head (WorkspaceHeader) draws the same TokenUsageSummary and ChatExportMenu, so their catch is read here at the component. Nothing
// is sent; no model is called.

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { webWalk } from "../lib/web_walk.mjs";

const SESSIONS = ["63002600-966e-4c96-880f-d91716fb074d", "7e92dd75-509e-43fb-b4c1-74414516bd4f", "64731ec3-4ba8-4a75-bcc7-6346dd478043"];
const FINGER = 43.5;
const MOUSE_MAX_H = 34;
const PLACES = {
  tools: "ComposerModelMenu.tsx", plain: "ChatComposer.tsx Plain", deepseek: "ComposerDeepSeekSwitch.tsx",
  crossed: "ChatComposer.tsx crossed-tools", token: "TokenUsageSummary.tsx", export: "ChatExportMenu.tsx",
  perm: "ComposerPermissionMenu.tsx",
};

const inPage = async (sid, phase) => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; };
  const label = (b) => ((b.getAttribute("aria-label") || "") + " " + (b.getAttribute("title") || "") + " " + (b.textContent || "")).trim();
  for (let waited = 0; waited < 20000 && !document.querySelector("form textarea"); waited += 250) await sleep(250);
  await sleep(800);
  // The press is repeated every 3 s while no strip stands: a page still hydrating under load drops the first one.
  for (let waited = 0; waited < 24000 && !document.querySelector("[data-chat-settings]"); waited += 200) {
    if (waited % 3000 === 0) { const core = [...document.querySelectorAll("[data-chat-core]")].find(shown); if (core) core.click(); }
    await sleep(200);
  }
  const strip = document.querySelector("[data-chat-settings]");
  const base = { probe: "tap-strip", sid, phase, width: innerWidth, height: innerHeight, coarse: matchMedia("(pointer: coarse)").matches, noStrip: !strip, out: [] };
  if (!strip) return base;
  await sleep(500);
  const kindOf = (b) => {
    const l = label(b);
    if (/^how edits happen/i.test(l)) return "perm";
    if (/^tool sets/i.test(l)) return "tools";
    if (/^plain\b/i.test((b.textContent || "").trim())) return "plain";
    if (/deepseek/i.test(l)) return "deepseek";
    if (/show token usage/i.test(l)) return "token";
    if (/export/i.test(l)) return "export";
    if (b.querySelector('svg[class*="pencil-ruler"]')) return "crossed";
    return "other:" + l.slice(0, 40);
  };
  const catchOf = async (el) => {
    el.scrollIntoView({ block: "center", inline: "nearest" });
    await sleep(120);
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const mine = (n) => Boolean(n) && (n === el || el.contains(n));
    const hit = document.elementFromPoint(cx, cy);
    const over = hit ? hit.tagName.toLowerCase() + (typeof hit.className === "string" ? "." + hit.className.split(" ")[0] : "") : "nothing";
    if (!mine(hit)) return { w: 0, h: 0, drawnW: Math.round(r.width), drawnH: Math.round(r.height), over };
    const reach = (dx, dy) => { let k = 0; while (k < 90 && mine(document.elementFromPoint(cx + dx * (k + 1), cy + dy * (k + 1)))) k++; return k; };
    return { w: reach(-1, 0) + reach(1, 0) + 1, h: reach(0, -1) + reach(0, 1) + 1, drawnW: Math.round(r.width), drawnH: Math.round(r.height) };
  };
  for (const b of [...strip.querySelectorAll("button")].filter(shown)) {
    const kind = kindOf(b);
    if (phase === "wide" && kind !== "perm") continue;
    base.out.push({ kind, ...(await catchOf(b)) });
  }
  return base;
};
const measureArgs = (sid, phase) => "async ({page}) => page.evaluate(([s, p]) => (" + inPage.toString() + ")(s, p), " + JSON.stringify([sid, phase]) + ")";

const walk = {
  app: "cloudcli",
  sizes: ["phone", "desktop"],
  steps: SESSIONS.flatMap((sid, i) => [
    { go: "/session/" + sid }, { wait: 3000 },
    { step: "strip-" + i, run: measureArgs(sid, "own") },
    { step: "wide-" + i, run: "async ({page}) => { if (page.viewportSize().width > 500) return { probe: \"skip\" }; await page.setViewportSize({ width: 700, height: 844 }); await new Promise((r) => setTimeout(r, 1200)); const got = await page.evaluate(([s, p]) => (" + inPage.toString() + ")(s, p), " + JSON.stringify([sid, "wide"]) + "); await page.setViewportSize({ width: 390, height: 844 }); await new Promise((r) => setTimeout(r, 600)); return got; }" },
  ]),
};

function collect(value, into) {
  if (value === null || typeof value !== "object") return into;
  if (value.probe === "tap-strip") { into.push(value); return into; }
  for (const inner of Object.values(value)) collect(inner, into);
  return into;
}

runCase(async () => {
  const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), timeoutMs: 280000 });
  const readings = [];
  for (const line of String(ran.stdout).split("\n")) { try { collect(JSON.parse(line), readings); } catch { continue; } }
  const seen = new Map(readings.map((r) => [r.phase + ":" + r.width + "x" + r.height + ":" + r.sid, r]));
  const all = [...seen.values()];
  const phone = all.filter((r) => r.phase === "own" && r.width === 390 && r.height === 844);
  const wide = all.filter((r) => r.phase === "wide" && r.width === 700);
  const desk = all.filter((r) => r.phase === "own" && r.width === 1440 && r.height === 900);
  if (!phone.length || !desk.length) return cannotRun("the walk gave no reading at 390x844 and 1440x900 (got " + [...new Set(all.map((r) => r.phase + ":" + r.width + "x" + r.height))].join(",") + ", exit " + ran.status + "): " + (String(ran.stdout) + String(ran.stderr)).trim().split("\n").slice(-2).join(" ").slice(0, 300));
  if (!phone.some((r) => r.coarse)) return cannotRun("the 390x844 variant is not a touch variant (pointer: coarse false): the finger catch cannot be judged");
  if (![...phone, ...desk].some((r) => !r.noStrip && !r.noCore)) return cannotRun("the core's press opened no settings strip at 390 or 1440 (noCore " + phone.concat(desk).map((r) => Boolean(r.noCore)).join(",") + ")");
  const pick = (rs, kind) => rs.flatMap((r) => r.out.filter((o) => o.kind === kind));
  const fails = [], unseen = [];
  const judge = (rs, kind, where) => {
    const got = pick(rs, kind);
    if (!got.length) { unseen.push(PLACES[kind] || kind); return; }
    const worst = got.reduce((a, b) => (Math.min(a.w, a.h) <= Math.min(b.w, b.h) ? a : b));
    if (worst.w < FINGER || worst.h < FINGER) fails.push((PLACES[kind] || kind) + " " + worst.w + "x" + worst.h + "@" + where + (worst.over ? " under " + worst.over : ""));
    if (worst.drawnH > MOUSE_MAX_H) fails.push((PLACES[kind] || kind) + " drawn " + worst.drawnH + " tall@" + where);
  };
  for (const kind of ["tools", "plain", "deepseek", "crossed", "token", "export"]) judge(phone, kind, "390");
  for (const o of phone.flatMap((r) => r.out).filter((o) => o.kind.startsWith("other:"))) if (o.w < FINGER || o.h < FINGER) fails.push("strip press '" + o.kind.slice(6) + "' " + o.w + "x" + o.h + "@390");
  judge(wide, "perm", "700");
  for (const o of desk.flatMap((r) => r.out)) {
    if (o.kind === "perm" || !(o.kind in PLACES)) { if (o.drawnH > MOUSE_MAX_H) fails.push((PLACES[o.kind] || o.kind) + " is drawn " + o.drawnH + " tall at 1440"); }
    if (o.kind in PLACES && (o.h > o.drawnH + 2 || o.w > o.drawnW + 2)) fails.push(PLACES[o.kind] + " lays a catch " + o.w + "x" + o.h + " at 1440, under a mouse (drawn " + o.drawnW + "x" + o.drawnH + ")");
    if (o.kind in PLACES && o.drawnH > MOUSE_MAX_H) fails.push(PLACES[o.kind] + " is drawn " + o.drawnH + " tall at 1440");
  }
  const uniq = [...new Set(fails)];
  if (uniq.length) return broken(uniq.join("; ") + (unseen.length ? "; not on screen: " + unseen.join(", ") : ""));
  if (unseen.length) return cannotRun("no failing press, but not on screen in " + SESSIONS.length + " chats: " + unseen.join(", "));
  return held("at 390 every press in the settings strip catches 44x44 and is drawn 32 px; at 700 wide under a finger the edit-mode pill does too; at 1440 each is drawn 32 px with no catch");
});
