// protects: src/modules/at-work/AtWorkFloor.tsx, src/modules/at-work/atWork.css
// writes: none
//
// THE "+N" PRESS ON AT WORK IS A FINGER'S SIZE AND STAYS LEVEL WITH THE CORES (card c-2773). A place with agents past its seats draws a press, "N more in <place>: show the list"
// (data-at-work-more). Its class line gave it h-8 px-2.5 with only finger:h-11, so on a phone it was 34x44 CSS px, under the 44x44 minimum (AtWorkFloor.tsx). Its margin in atWork.css
// (.at-work-more, --at-work-more-half) centres it on the cores; a cure to its width must leave that centring true (atWork.css).
// GET /api/dispatch-souls/launches is answered with six running chats (one place), so the place has agents past its seats at 1440x900 (four seats) and at 390x844 (a core and three riders).
// The page is reloaded after the fakes so they meet the first load, with its socket silenced (lib/at_work_reload.mjs) so a live frame cannot replace the faked launches.
// The press's box is read in the page. No model call, nothing written (the faked read is a GET).
// BROKEN names each place that fails: the phone box under 44x44 (AtWorkFloor.tsx) and a centre off the cores' middle by more than 2 px (atWork.css).

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { webWalk } from "../lib/web_walk.mjs";
import { picture } from "../lib/at_work_held.mjs";
import { tailOf, sizeName } from "../lib/at_work_reads.mjs";
import { reloadStep } from "../lib/at_work_reload.mjs";

const NOW = Math.floor(Date.now() / 1000);
const chat = (i) => ({ launch_id: "scn-" + i, launched_by: "sess-" + i, dispatcher_work: false, role: "Zephyr chat role " + i, agent: "hephaestus", brief: "Zephyr chat title " + i, provider: "claude", model: "claude-opus-4-5", blocked: false, cpu_wait: null, state: "running", status: "running", cause: "", started_at: NOW - 300 - i, ended_at: null, duration_s: null, cost_usd: null, tokens: null, tokens_in: null, tokens_out: null });
const LAUNCHES = [1, 2, 3, 4, 5, 6].map(chat);

// Runs in the page. Everything it needs is inside it.
async function measure() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 60 && !document.querySelector("[data-at-work-more]"); i += 1) await sleep(100);
  await sleep(400);
  const round = (n) => Math.round(n * 10) / 10;
  const presses = [...document.querySelectorAll("[data-at-work-more]")].map((e) => {
    const b = e.getBoundingClientRect();
    const seats = e.closest(".at-work-seats");
    const core = seats ? parseFloat(getComputedStyle(seats).getPropertyValue("--at-work-core")) : NaN;
    const mid = seats ? seats.getBoundingClientRect().top + core / 2 : NaN;
    return { label: e.getAttribute("aria-label") || "", w: round(b.width), h: round(b.height), off: round(Math.abs(b.top + b.height / 2 - mid)) };
  });
  return { probe: "more", width: innerWidth, presses };
}

async function once() {
  const run = "async ({page}) => page.evaluate(" + measure.toString() + ")";
  const steps = [
    { fake: "/api/dispatch-souls/launches", answer: 200, body: { at: Date.now(), launches: LAUNCHES } },
    { fake: "/api/autopilot", answer: 200, body: picture(true) },
    { step: "reload", run: reloadStep("floor") }, { open: "atwork" }, { wait: 1200 }, { step: "more", run },
  ];
  const ran = await webWalk(["run", "-"], { input: JSON.stringify({ app: "cloudcli", sizes: ["desktop", "phone"], steps }), timeoutMs: 230000 });
  const probes = [];
  const collect = (v) => { if (v === null || typeof v !== "object") return; if (v.probe === "more") probes.push(v); for (const x of Object.values(v)) collect(x); };
  for (const line of String(ran.stdout).split("\n")) { try { collect(JSON.parse(line)); } catch { continue; } }
  return { ran, probes };
}

runCase(async () => {
  const last = await once();
  if (last.probes.length < 2 || !last.probes.every((p) => p.presses.length > 0)) {
    const got = last.probes.map((p) => sizeName(p.width) + " " + p.presses.length + " presses").join("; ");
    return cannotRun("the faked six chats drew no +N press (saw " + (got || "no readings") + "; exit " + last.ran.status + "): " + tailOf(last.ran));
  }
  const wrong = [];
  for (const p of last.probes) {
    const phone = p.width < 700;
    for (const x of p.presses) {
      if (phone && (x.w < 44 || x.h < 44)) wrong.push(sizeName(p.width) + ": the press \"" + x.label + "\" is " + x.w + "x" + x.h + " CSS px, under 44x44 (src/modules/at-work/AtWorkFloor.tsx: its class line has no finger:min-w-11)");
      if (x.off > 2) wrong.push(sizeName(p.width) + ": the press \"" + x.label + "\" has its centre " + x.off + " px off the cores' middle (src/modules/at-work/atWork.css: .at-work-more margin)");
    }
  }
  if (wrong.length) return broken(wrong.length + " gaps: " + wrong.join("; "));
  return held("every +N press was at least 44x44 on the phone and level with the cores' middle at 1440 and 390 wide: " + last.probes.map((p) => sizeName(p.width) + " " + p.presses.map((x) => x.w + "x" + x.h).join(",")).join("; "));
});
