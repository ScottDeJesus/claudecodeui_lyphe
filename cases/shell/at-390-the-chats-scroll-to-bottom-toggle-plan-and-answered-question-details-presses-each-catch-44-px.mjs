// protects: src/modules/chat/ChatInterface.tsx, src/modules/chat/tools/PlanDisplay.tsx, src/modules/chat/tools/ContentRenderers/AnsweredQuestion.tsx
// writes: none
//
// Card "The Scroll to bottom button is hard to hit with a finger on a phone": three plain chat presses drew 32 px or 28 px and laid
// no finger catch — the Scroll to bottom press shown once the transcript is scrolled up (ChatInterface.tsx, h-8 w-8 in a
// pointer-events-none wrapper), the plan card's Toggle plan trigger (PlanDisplay.tsx, h-8 w-8) and the answered question's
// details toggle (AnsweredQuestion.tsx, h-7 w-7). Real chats on this box's disk holding an ExitPlanMode plan and an
// AskUserQuestion are found at run time (smallest first) and opened at 390x844 (a touch variant) and 1440x900. The transcript's
// scroller is moved up by the page itself (the walk's {scroll: "top"} does not reach it), which draws Scroll to bottom.
// Each press is MEASURED BY HIT TEST: from its centre elementFromPoint walks out along x and y while it lands on the press or
// inside it, so a ::before catch or a transparent hit area counts and a neighbour drawn over it is subtracted. At 390 each must
// catch 43.5x43.5 or more; at 1440 each must still draw under 36 px tall and wide (the mouse size is kept).
// A BROKEN line names the file of each press that fails. Nothing is pressed; no model is called; nothing is written.

import { execFileSync } from "node:child_process";
import os from "node:os";
import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { webWalk } from "../lib/web_walk.mjs";

const FINGER = 43.5;
const MOUSE_MAX = 36;
const PLACES = {
  bottom: "src/modules/chat/ChatInterface.tsx (Scroll to bottom)",
  plan: "src/modules/chat/tools/PlanDisplay.tsx (Toggle plan)",
  details: "src/modules/chat/tools/ContentRenderers/AnsweredQuestion.tsx (question details toggle)",
};

// A chat holding a real call of the tool (not one that only names it), its subagents' files left out; for AskUserQuestion, one
// whose answer came back (the card draws AnsweredQuestion only then). Smallest first.
function chatsHolding(word, limit) {
  let listed = "";
  const answered = word === "AskUserQuestion" ? " | xargs -r grep -lF '\"answers\"'" : "";
  try {
    listed = execFileSync("bash", ["-c", "cd \"$1\" && grep -rlE --include='*.jsonl' \"$2\" . | grep -v '/subagents/'" + answered + " | xargs -r ls -Sr | head -n \"$3\"", "_", os.homedir() + "/.claude/projects", '"type":"tool_use","id":"[^"]+","name":"' + word + '"', String(limit)], { encoding: "utf8", timeout: 90000 });
  } catch (error) { listed = String(error.stdout ?? ""); }
  return listed.split("\n").map((l) => l.trim()).filter(Boolean).map((p) => p.split("/").pop().replace(/\.jsonl$/, "")).filter((s) => /^[0-9a-f-]{36}$/.test(s));
}

const inPage = async (sid) => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; };
  const kinds = {
    bottom: () => [...document.querySelectorAll("button")].filter((b) => /^scroll to bottom$/i.test((b.getAttribute("aria-label") || "").trim())),
    plan: () => [...document.querySelectorAll("button")].filter((b) => /toggle plan/i.test(b.textContent || "")),
    details: () => [...document.querySelectorAll("header > button[aria-expanded]")].filter((b) => b.querySelector("svg.lucide-chevron-down")),
  };
  const desc = (n) => (n ? (n.tagName.toLowerCase() + (n.getAttribute("aria-label") ? "[" + n.getAttribute("aria-label") + "]" : "")).slice(0, 60) : "nothing");
  const catchOf = async (el, center) => {
    if (center) { el.scrollIntoView({ block: "center", inline: "nearest" }); await sleep(150); }
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const mine = (n) => Boolean(n) && (n === el || el.contains(n));
    const hit = document.elementFromPoint(cx, cy);
    if (!mine(hit)) return { w: 0, h: 0, drawnW: Math.round(r.width), drawnH: Math.round(r.height), over: desc(hit) };
    const reach = (dx, dy) => { let k = 0; while (k < 90 && mine(document.elementFromPoint(cx + dx * (k + 1), cy + dy * (k + 1)))) k++; return k; };
    return { w: reach(-1, 0) + reach(1, 0) + 1, h: reach(0, -1) + reach(0, 1) + 1, drawnW: Math.round(r.width), drawnH: Math.round(r.height) };
  };
  const scroller = () => document.querySelector(".chat-messages-pane") || [...document.querySelectorAll("*")].filter((n) => n.scrollHeight > n.clientHeight + 200 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)).sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
  for (let waited = 0; waited < 20000 && !(document.querySelector("form textarea") && document.querySelector(".chat-message")); waited += 250) await sleep(250);
  await sleep(1500);
  const out = {};
  for (let pass = 0; pass < 10; pass++) {
    const s = scroller();
    if (s && s.scrollHeight - s.clientHeight - s.scrollTop < 300 && pass === 0) {
      s.dispatchEvent(new WheelEvent("wheel", { deltaY: -800, bubbles: true }));
      s.scrollTop = Math.max(0, s.scrollTop - 1200);
      await sleep(900);
    }
    if (!out.bottom) { const b = kinds.bottom().filter(shown)[0]; if (b) out.bottom = [await catchOf(b, false)]; }
    for (const kind of ["plan", "details"]) {
      if (out[kind]) continue;
      const els = kinds[kind]().filter(shown).slice(0, 2);
      if (els.length) { out[kind] = []; for (const el of els) out[kind].push(await catchOf(el, true)); }
    }
    if (!out.bottom) { const b = kinds.bottom().filter(shown)[0]; if (b) out.bottom = [await catchOf(b, false)]; }
    if (out.bottom && out.plan && out.details) break;
    if (!s) break;
    s.dispatchEvent(new WheelEvent("wheel", { deltaY: -800, bubbles: true }));
    s.scrollTop = Math.max(0, s.scrollTop - 1500);
    await sleep(800);
  }
  return { probe: "tap-scroll-bottom", sid, width: innerWidth, height: innerHeight, coarse: matchMedia("(pointer: coarse)").matches, out };
};
const measure = (sid) => "async ({page}) => page.evaluate(" + inPage.toString() + ", " + JSON.stringify(sid) + ")";

function collect(value, into) {
  if (value === null || typeof value !== "object") return into;
  if (value.probe === "tap-scroll-bottom") { into.push(value); return into; }
  for (const inner of Object.values(value)) collect(inner, into);
  return into;
}

runCase(async () => {
  const plans = chatsHolding("ExitPlanMode", 2), asks = chatsHolding("AskUserQuestion", 2);
  const sessions = [...new Set([...plans, ...asks])];
  if (!plans.length || !asks.length) return cannotRun("no chat on this box's disk holds an ExitPlanMode plan and an AskUserQuestion (plans " + plans.length + ", questions " + asks.length + ")");
  const walk = { app: "cloudcli", sizes: ["phone", "desktop"], steps: sessions.flatMap((sid, i) => [{ go: "/session/" + sid }, { wait: 3000 }, { step: "measure-" + i, run: measure(sid) }]) };
  const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), timeoutMs: 280000 });
  const readings = [];
  for (const line of String(ran.stdout).split("\n")) { try { collect(JSON.parse(line), readings); } catch { continue; } }
  const seen = new Map(readings.map((r) => [r.width + "x" + r.height + ":" + r.sid, r]));
  const at = (w, h) => [...seen.values()].filter((r) => r.width === w && r.height === h);
  const phone = at(390, 844), desk = at(1440, 900);
  if (!phone.length || !desk.length) return cannotRun("the walk gave no reading at 390x844 and 1440x900 (got " + [...new Set(readings.map((r) => r.width + "x" + r.height))].join(",") + ", exit " + ran.status + "): " + (String(ran.stdout) + String(ran.stderr)).trim().split("\n").slice(-2).join(" ").slice(0, 300));
  if (!phone.some((r) => r.coarse)) return cannotRun("the 390x844 variant is not a touch variant (pointer: coarse false): the finger catch cannot be judged");
  const all = (rs, kind) => rs.flatMap((r) => r.out[kind] || []);
  const fails = [], unseen = [], said = [];
  for (const kind of Object.keys(PLACES)) {
    const got = all(phone, kind);
    if (!got.length) { unseen.push(PLACES[kind]); continue; }
    const worst = got.reduce((a, b) => (Math.min(a.w, a.h) <= Math.min(b.w, b.h) ? a : b));
    said.push(kind + " " + worst.w + "x" + worst.h);
    if (worst.w < FINGER || worst.h < FINGER) fails.push(PLACES[kind] + " catches " + worst.w + "x" + worst.h + " at 390, under 44x44" + (worst.over ? " (drawn over by " + worst.over + ")" : ""));
    const big = all(desk, kind).find((g) => g.drawnW >= MOUSE_MAX || g.drawnH >= MOUSE_MAX);
    if (big) fails.push(PLACES[kind] + " draws " + big.drawnW + "x" + big.drawnH + " at 1440, past its mouse size");
  }
  if (fails.length) return broken(fails.join("; ") + (unseen.length ? "; not on screen at 390: " + unseen.join(", ") : ""));
  if (unseen.length) return cannotRun("no failing press, but not on screen at 390 in " + sessions.length + " chats: " + unseen.join(", "));
  return held("at 390 Scroll to bottom, Toggle plan and the answered question's details toggle each catch 44x44 (" + said.join(", ") + "); at 1440 each draws under 36 px");
});
