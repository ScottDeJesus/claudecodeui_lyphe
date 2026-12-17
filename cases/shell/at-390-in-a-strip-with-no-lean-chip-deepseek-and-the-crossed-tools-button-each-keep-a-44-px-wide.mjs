// protects: src/modules/chat/composer/ChatComposer.tsx, src/modules/chat/composer/ComposerDeepSeekSwitch.tsx
// writes: none
//
// A chat that is not Claude's draws no Lean chip (ComposerLeanChip), so in its settings strip the DeepSeek Flash chip (32 wide) and the
// crossed-tools button (32 wide) stand side by side a gap-x apart. Under a finger each takes a 44x44 catch laid over its neighbour's
// gap, and the later one is drawn on top, so the earlier one's catch is cut short. The strip is opened by the core's press at 390 (a
// touch variant); the Lean chip's controls are taken out of the layout, which is the layout a non-Claude chat has; each press is
// MEASURED BY HIT TEST (elementFromPoint walked out from its centre). Both must catch 43.5 or more both ways. No model is called.

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { webWalk } from "../lib/web_walk.mjs";

const SID = "63002600-966e-4c96-880f-d91716fb074d";
const FINGER = 43.5;
const inPage = async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  for (let w = 0; w < 20000 && !document.querySelector("form textarea"); w += 250) await sleep(250);
  await sleep(800);
  // The press is repeated every 3 s while no strip stands: a page still hydrating under load drops the first one.
  for (let w = 0; w < 24000 && !document.querySelector("[data-chat-settings]"); w += 200) {
    if (w % 3000 === 0) { const c = [...document.querySelectorAll("[data-chat-core]")].find(shown); if (c) c.click(); }
    await sleep(200);
  }
  const strip = document.querySelector("[data-chat-settings]");
  const base = { probe: "tap-gap", width: innerWidth, coarse: matchMedia("(pointer: coarse)").matches, noStrip: !strip };
  if (!strip) return base;
  await sleep(500);
  const lab = (b) => ((b.getAttribute("aria-label") || "") + " " + (b.getAttribute("title") || "") + " " + (b.textContent || "")).trim();
  for (const b of [...strip.querySelectorAll("button")].filter(shown)) if (/^lean context|thinking/i.test(lab(b))) b.style.display = "none";
  await sleep(300);
  const catchOf = async (b) => {
    b.scrollIntoView({ block: "center" }); await sleep(100);
    const r = b.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const mine = (n) => Boolean(n) && (n === b || b.contains(n));
    const reach = (dx, dy) => { let k = 0; while (k < 90 && mine(document.elementFromPoint(cx + dx * (k + 1), cy + dy * (k + 1)))) k++; return k; };
    return { w: reach(-1, 0) + reach(1, 0) + 1, h: reach(0, -1) + reach(0, 1) + 1, drawnW: Math.round(r.width) };
  };
  const ds = [...strip.querySelectorAll("button")].find((b) => shown(b) && /deepseek/i.test(lab(b)));
  const cr = [...strip.querySelectorAll("button")].find((b) => shown(b) && b.querySelector('svg[class*="pencil-ruler"]'));
  base.deepseek = ds ? await catchOf(ds) : null;
  base.crossed = cr ? await catchOf(cr) : null;
  return base;
};
const walk = { app: "cloudcli", sizes: ["phone"], steps: [{ go: "/session/" + SID }, { wait: 3000 }, { step: "gap", run: "async ({page}) => page.evaluate(" + inPage.toString() + ")" }] };
function collect(v, into) { if (v === null || typeof v !== "object") return into; if (v.probe === "tap-gap") { into.push(v); return into; } for (const x of Object.values(v)) collect(x, into); return into; }

runCase(async () => {
  const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), timeoutMs: 200000 });
  const rs = [];
  for (const line of String(ran.stdout).split("\n")) { try { collect(JSON.parse(line), rs); } catch { continue; } }
  const r = rs.find((x) => x.width === 390);
  if (!r) return cannotRun("no reading at 390 (exit " + ran.status + ")");
  if (!r.coarse) return cannotRun("the 390 variant is not a touch variant");
  if (r.noStrip) return cannotRun("the core's press opened no settings strip");
  if (!r.deepseek || !r.crossed) return cannotRun("the strip drew no " + (!r.deepseek ? "DeepSeek chip" : "crossed-tools button"));
  const fails = [];
  if (r.deepseek.w < FINGER || r.deepseek.h < FINGER) fails.push("ComposerDeepSeekSwitch.tsx " + r.deepseek.w + "x" + r.deepseek.h);
  if (r.crossed.w < FINGER || r.crossed.h < FINGER) fails.push("ChatComposer.tsx crossed-tools " + r.crossed.w + "x" + r.crossed.h);
  if (fails.length) return broken("with no Lean chip between them: " + fails.join("; ") + " at 390");
  return held("with no Lean chip, DeepSeek Flash and the crossed-tools button each catch 44x44 at 390");
});
