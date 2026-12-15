// protects: src/modules/chat/tools/RawParamsFold.tsx, src/modules/chat/tools/CollapsibleDisplay.tsx, src/modules/chat/tools/PlanDisplay.tsx
// writes: none
//
// Card "The raw-params caret never turns" (b-153 c-2607), review round 1: the fold the card's cure extracted (RawParamsFold,
// drawn by CollapsibleDisplay under a tool call and by PlanDisplay under a plan) has a trigger of py-0.5 text-[11px]: 22 px
// tall, with no finger catch, so under a finger it breaks the touch law (every press catches 44 px). Both consumers are
// mounted from the dev client's served source with show-raw-parameters on, at 390x844 (a touch variant) and 1440x900, through
// the web walk. Each 'raw params' trigger is MEASURED BY HIT TEST: from its centre, elementFromPoint walks out along x and y
// while it lands on the trigger or inside it, so a ::before catch counts and a neighbour drawn over it is subtracted. At 390
// each must catch 43.5x43.5 or more; at 1440 each must still draw under 36 px tall (the mouse size is kept). A BROKEN line
// names the consumer of each trigger that fails. Nothing is pressed; no model is called; nothing is written; the host is removed.

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { webWalk } from "../lib/web_walk.mjs";

const FINGER = 43.5;
const MOUSE_MAX = 36;
const NAMES = ["src/modules/chat/tools/CollapsibleDisplay.tsx (tool call)", "src/modules/chat/tools/PlanDisplay.tsx (plan)"];

const inPage = async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const src = await (await fetch("/src/modules/chat/tools/CollapsibleDisplay.tsx")).text();
  const ra = src.match(/["'](\/node_modules\/\.vite\/deps\/react\.js\?v=[^"']+)["']/);
  const mainSrc = await (await fetch("/src/main.tsx")).text();
  const da = mainSrc.match(/["'](\/node_modules\/\.vite\/deps\/react-dom_client\.js\?v=[^"']+)["']/);
  const base = { probe: "raw-params-catch", width: innerWidth, height: innerHeight, coarse: matchMedia("(pointer: coarse)").matches };
  if (!ra || !da) return { ...base, cannot: "the page's React was not found" };
  const R = await import(ra[1]); const React = R.default || R;
  const D = await import(da[1]); const createRoot = D.createRoot || (D.default && D.default.createRoot);
  const CD = (await import("/src/modules/chat/tools/CollapsibleDisplay.tsx")).CollapsibleDisplay;
  const PD = (await import("/src/modules/chat/tools/PlanDisplay.tsx")).PlanDisplay;
  const host = document.createElement("div");
  host.className = "bg-background text-foreground";
  host.style.cssText = "position:fixed;inset:0;z-index:2147483000;padding:16px;overflow:auto";
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    root.render(React.createElement("div", null,
      React.createElement("div", { "data-case-fold": "0" }, React.createElement(CD, { toolName: "Bash", title: "ls", defaultOpen: true, showRawParameters: true, rawContent: '{"command":"ls"}', toolCategory: "bash", children: React.createElement("div", null, "tool body") })),
      React.createElement("div", { "data-case-fold": "1" }, React.createElement(PD, { title: "Plan", content: "1. step one", defaultOpen: true, showRawParameters: true, rawContent: '{"plan":"x"}', toolName: "ExitPlanMode" }))));
    await sleep(700);
    const out = [];
    for (const i of [0, 1]) {
      const el = [...host.querySelectorAll('[data-case-fold="' + i + '"] button')].find((b) => /raw params/i.test(b.textContent || ""));
      if (!el) { out.push({ missing: true }); continue; }
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const mine = (n) => Boolean(n) && (n === el || el.contains(n));
      const hit = document.elementFromPoint(cx, cy);
      if (!mine(hit)) { out.push({ w: 0, h: 0, drawnW: Math.round(r.width), drawnH: Math.round(r.height) }); continue; }
      const reach = (dx, dy) => { let k = 0; while (k < 90 && mine(document.elementFromPoint(cx + dx * (k + 1), cy + dy * (k + 1)))) k++; return k; };
      out.push({ w: reach(-1, 0) + reach(1, 0) + 1, h: reach(0, -1) + reach(0, 1) + 1, drawnW: Math.round(r.width), drawnH: Math.round(r.height) });
    }
    return { ...base, out };
  } finally {
    try { root.unmount(); } catch {}
    host.remove();
  }
};

function collect(value, into) {
  if (value === null || typeof value !== "object") return into;
  if (value.probe === "raw-params-catch") { into.push(value); return into; }
  for (const inner of Object.values(value)) collect(inner, into);
  return into;
}

runCase(async () => {
  const walk = { app: "cloudcli", sizes: ["phone", "desktop"], steps: [{ go: "/" }, { wait: 2000 }, { step: "raw-params-catch", run: "async ({page}) => page.evaluate(" + inPage.toString() + ")" }] };
  const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), timeoutMs: 240000 });
  const readings = [];
  for (const line of String(ran.stdout).split("\n")) { try { collect(JSON.parse(line), readings); } catch { continue; } }
  const phone = readings.find((r) => r.width === 390 && r.height === 844);
  const desk = readings.find((r) => r.width === 1440 && r.height === 900);
  if (!phone || !desk) return cannotRun("the walk gave no reading at 390x844 and 1440x900 (exit " + ran.status + "): " + (String(ran.stdout) + String(ran.stderr)).trim().split("\n").slice(-2).join(" ").slice(0, 300));
  if (phone.cannot || desk.cannot) return cannotRun(phone.cannot || desk.cannot);
  if (!phone.coarse) return cannotRun("the 390x844 variant is not a touch variant (pointer: coarse false)");
  const fails = [], said = [];
  for (const i of [0, 1]) {
    const p = phone.out[i], d = desk.out[i];
    if (!p || p.missing || !d || d.missing) { fails.push(NAMES[i] + " drew no 'raw params' trigger"); continue; }
    if (p.w < FINGER || p.h < FINGER) fails.push(NAMES[i] + " raw params catches " + p.w + "x" + p.h + " at 390, under 44x44");
    if (d.drawnH >= MOUSE_MAX) fails.push(NAMES[i] + " raw params draws " + d.drawnH + " px tall at 1440, past its mouse size");
    said.push(NAMES[i].split(" ")[0].split("/").pop() + " " + p.w + "x" + p.h + " at 390, " + d.drawnH + " px at 1440");
  }
  if (fails.length) return broken(fails.join("; "));
  return held("each raw params trigger catches 44x44 under a finger and keeps its mouse size: " + said.join("; "));
});