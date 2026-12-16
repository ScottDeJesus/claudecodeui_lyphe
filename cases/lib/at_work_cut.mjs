// at_work_cut.mjs — the walk the At work "cut off words" cases share (cases/atwork/).
//   walkCut({view, surfaces, need}) -> {probes, why}   At work walked at 1440x900 and 390x844 with GET /api/dispatch-souls/launches answered with
//     three running souls (long free-form titles and role lines, one place each: chats, roadmap, R&D) and one soul the CPU limit holds
//     (long title and role), GET /api/autopilot answered master on with seven routines; the page is reloaded after the fakes so they meet
//     the first load, with the view (floor or list) kept in localStorage. A live frame from the socket can replace the faked launches, so a
//     walk that did not show them is run again, three times at most. Every probe is {probe:"cut", width, found:{surface:n}, cuts:[{surface,kind,text,by}]}.
//   verdictOf(probes, surfaces, files) -> the BROKEN sentence, or null when nothing is cut
// A word is CUT when its own box or an ancestor's clip (overflow hidden or clip, an ellipsis, a line clamp) hides part of it and neither it nor an
// ancestor carries data-cut="intended". The title attribute of a sibling control is never a way to read it: the card asks for the whole words on every pointer.
import { webWalk } from "./web_walk.mjs";
import { picture } from "./at_work_held.mjs";
import { tailOf, sizeName } from "./at_work_reads.mjs";

const NOW = Math.floor(Date.now() / 1000);
const soul = (i, brief, role, extra = {}) => ({ launch_id: "scn-" + i, launched_by: "sess-" + i, dispatcher_work: false, role, agent: "hephaestus", brief, provider: "claude", model: "claude-opus-4-5", blocked: false, cpu_wait: null, state: "running", status: "running", cause: "", started_at: NOW - 300 - i, ended_at: null, duration_s: null, cost_usd: null, tokens: null, tokens_in: null, tokens_out: null, ...extra });
export const LAUNCHES = [
  soul(1, "Zephyr running title one of a very long free-form card title that goes on and on past any seat width", "Zephyr running role one of an adversarial reviewer of the whole phase"),
  soul(2, "Zephyr running title two of an equally long chat title that a finger must be able to read in full", "Zephyr running role two of a builder of the phase", { launched_by: null, dispatcher_work: true }),
  soul(3, "Zephyr running title three of a third long title for the research place on the floor", "Zephyr running role three of a scout", { launched_by: null, agent: "scout" }),
  soul(4, "Zephyr waiting title of a very long title that the bench row must carry whole for a finger to read", "Zephyr waiting role of a heal builder of long things", { launched_by: null, cpu_wait: { launch: "scn-4", since: NOW - 60, words: "the box is full" } }),
];

// Runs in the page. Everything it needs is inside it.
async function measure(arg) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const round = (n) => Math.round(n * 10) / 10;
  const visible = (e) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
  const roots = (surface) => {
    if (surface === "floor") return [...document.querySelectorAll("[data-at-work-floor]")];
    if (surface === "list") return [...document.querySelectorAll("[data-at-work-list]")];
    if (surface === "bench") return [...document.querySelectorAll("[data-at-work-waiting]")];
    return [...document.querySelectorAll("[data-autopilot-switches]")];
  };
  const mine = { floor: /zephyr running/i, list: /zephyr running/i, bench: /./, switches: /./ };
  const leavesOf = (surface) => roots(surface).flatMap((root) => [...root.querySelectorAll("*")]
    .filter((e) => e.children.length === 0 && (e.textContent || "").trim() && visible(e) && mine[surface].test(e.textContent))
    .map((e) => ({ e, root })));
  const clips = (cs) => (/^(hidden|clip)$/.test(cs.overflowX) ? 1 : 0) | (/^(hidden|clip)$/.test(cs.overflowY) ? 2 : 0);
  const cutBy = (e, root) => {
    if (e.closest('[data-cut="intended"]')) return 0;
    let worst = 0;
    const own = getComputedStyle(e);
    if (clips(own) & 1 && e.scrollWidth - e.clientWidth > 1) worst = Math.max(worst, e.scrollWidth - e.clientWidth);
    if (clips(own) & 2 && e.scrollHeight - e.clientHeight > 1) worst = Math.max(worst, e.scrollHeight - e.clientHeight);
    const r = e.getBoundingClientRect();
    for (let a = e.parentElement; a; a = a.parentElement) {
      const c = clips(getComputedStyle(a));
      const b = a.getBoundingClientRect();
      if (c & 1) worst = Math.max(worst, r.right - b.right, b.left - r.left);
      if (c & 2) worst = Math.max(worst, r.bottom - b.bottom, b.top - r.top);
      if (a === root) break;
    }
    return worst > 1 ? round(worst) : 0;
  };
  const want = arg.surfaces.filter((s) => arg.need[s] > 0);
  for (let i = 0; i < 60 && !want.every((s) => leavesOf(s).length >= arg.need[s]); i += 1) await sleep(100);
  await sleep(300);
  const found = {};
  const cuts = [];
  for (const surface of arg.surfaces) {
    const list = leavesOf(surface);
    found[surface] = list.length;
    for (const { e, root } of list) {
      const by = cutBy(e, root);
      const text = e.textContent.trim();
      if (by > 0) cuts.push({ surface, kind: /title/i.test(text) ? "title" : /role/i.test(text) ? "role" : "words", text: text.slice(0, 48), by });
    }
  }
  return { probe: "cut", width: innerWidth, found, cuts };
}

const reload = (view) => "async ({page}) => { await page.evaluate((v) => localStorage.setItem('at-work.view', v), '" + view + "'); await page.reload(); await page.waitForTimeout(2500); }";

async function once(view, surfaces, need) {
  const run = "async ({page}) => page.evaluate(" + measure.toString() + ", " + JSON.stringify({ surfaces, need }) + ")";
  const steps = [
    { fake: "/api/dispatch-souls/launches", answer: 200, body: { at: Date.now(), launches: LAUNCHES } },
    { fake: "/api/autopilot", answer: 200, body: picture(true) },
    { step: "reload", run: reload(view) }, { open: "atwork" }, { wait: 1200 }, { step: "cut", run },
  ];
  const ran = await webWalk(["run", "-"], { input: JSON.stringify({ app: "cloudcli", sizes: ["desktop", "phone"], steps }), timeoutMs: 230000 });
  const probes = [];
  const collect = (v) => { if (v === null || typeof v !== "object") return; if (v.probe === "cut") probes.push(v); for (const x of Object.values(v)) collect(x); };
  for (const line of String(ran.stdout).split("\n")) { try { collect(JSON.parse(line)); } catch { continue; } }
  return { ran, probes };
}

export async function walkCut({ view, surfaces, need }) {
  let last = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    last = await once(view, surfaces, need);
    const complete = last.probes.length >= 2 && last.probes.every((p) => surfaces.every((s) => p.found[s] >= need[s]));
    if (complete) return { probes: last.probes, why: null };
  }
  const got = last.probes.map((p) => sizeName(p.width) + " " + JSON.stringify(p.found)).join("; ");
  return { probes: last.probes, why: "the faked launches did not show in " + 3 + " walks (needed " + JSON.stringify(need) + "; saw " + (got || "no readings") + "; exit " + last.ran.status + "): " + tailOf(last.ran) };
}

export function verdictOf(probes, files) {
  const wrong = [];
  for (const p of probes) for (const c of p.cuts) wrong.push(sizeName(p.width) + ": " + c.surface + " " + c.kind + " \"" + c.text + "\" is cut by " + c.by + " px with no way to read it and no data-cut=intended (" + files[c.surface] + ")");
  return wrong.length ? wrong.length + " cut words: " + wrong.slice(0, 8).join("; ") : null;
}
