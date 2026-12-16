// protects: server/modules/autopilot/autopilot.service.ts, server/modules/autopilot/autopilot.routes.ts
// writes: none
//
// A BURST OF AUTOPILOT READS IS ONE CHECK, OR TWO AT MOST (card c-2755). GET /api/autopilot spawned one `python3 -P -m autopilot show --json`
// per request, so one page's reads arriving together cost one process each (measured 2026-12-15: 94 spawns in 70 s). Here the page, at both
// widths, fires six reads at once, three bursts with a quiet gap between; a sampler on this side reads /proc every few milliseconds and counts
// the distinct pids of that command that first appear while a burst is out. A burst may share the flight already out and give its later
// arrivals one more shared check, so at most two. Other tabs of the live server add spawns of their own and never remove any, so the BEST of
// the three bursts is judged. Every read must still answer 200 with the same three fields, and a lone read in the quiet must start its own
// check (no stored answer). The sampler is proved first on a spawn the case makes itself. No model call, nothing written (GETs only).

import fs from "node:fs";
import { execFile } from "node:child_process";
import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { walkAtWork, tailOf, sizeName, PAGE_HEAD } from "../lib/at_work_reads.mjs";

const SHOW = /(^|\0)-m\0autopilot\0show(\0|$)/;
const DOOR = (process.env.HOME || "/home/lyphe") + "/.claude/scripts/autopilot";
const MOST = 2;
const BEFORE_MS = 60;
const AFTER_MS = 120;

// Distinct pids of the show command, each with the moment it was first seen. A pid whose cmdline was not yet the command is read again.
function sampler() {
  const looks = new Map();
  const hits = [];
  let stop = false;
  const loop = (async () => {
    while (!stop) {
      let names;
      try { names = fs.readdirSync("/proc"); } catch { break; }
      const now = Date.now();
      for (const name of names) {
        if (!/^\d+$/.test(name)) continue;
        const seen = looks.get(name) ?? 0;
        if (seen >= 3) continue;
        looks.set(name, seen + 1);
        try {
          if (SHOW.test(fs.readFileSync("/proc/" + name + "/cmdline", "latin1"))) { looks.set(name, 3); hits.push({ pid: name, at: now }); }
        } catch { looks.set(name, 3); }
      }
      await new Promise((resolve) => setTimeout(resolve, 4));
    }
  })();
  return { hits, end: async () => { stop = true; await loop; } };
}

const within = (hits, t0, t1) => hits.filter((h) => h.at >= t0 - BEFORE_MS && h.at <= t1 + AFTER_MS).length;

const BURST = `async ({page}) => page.evaluate(async () => {` + PAGE_HEAD + `
  const auth = { headers: { Authorization: 'Bearer ' + localStorage.getItem('auth-token') } };
  const rounds = [];
  for (let n = 0; n < 3; n += 1) {
    await sleep(1800);
    const t0 = Date.now();
    const got = await Promise.all(Array.from({ length: 6 }, () => fetch('/api/autopilot', auth).then(async (res) => ({ code: res.status, text: await res.text() }), () => ({ code: 'abort', text: '' }))));
    const t1 = Date.now();
    rounds.push({ t0, t1, codes: got.map((g) => g.code), shapes: got.map((g) => { try { const b = JSON.parse(g.text); return Object.keys(b).join(',') + '/' + (Array.isArray(b.routines) ? b.routines.length : 'none'); } catch { return 'unreadable'; } }) });
  }
  await sleep(1800);
  const l0 = Date.now();
  const lone = await fetch('/api/autopilot', auth).then((res) => res.status, () => 'abort');
  const l1 = Date.now();
  return { probe: 'burst', width: innerWidth, rounds, lone: { t0: l0, t1: l1, code: lone } };
})`;

runCase(async () => {
  const s = sampler();
  const control0 = Date.now();
  await new Promise((resolve) => execFile(DOOR, ["show", "--json"], { timeout: 30000 }, () => resolve()));
  const control1 = Date.now();
  let walked;
  try {
    walked = await walkAtWork([{ open: "atwork" }, { wait: 2500 }, { step: "burst", run: BURST }]);
  } finally {
    await s.end();
  }
  if (within(s.hits, control0, control1) < 1) return cannotRun("the sampler never saw the control spawn of " + DOOR + " show --json in /proc");
  const probes = walked.probes.filter((p) => p.probe === "burst");
  if (probes.length < 2) return cannotRun("the walk gave " + probes.length + " of 2 burst readings (exit " + walked.ran.status + "): " + tailOf(walked.ran));
  const wrong = [];
  const said = [];
  for (const p of probes) {
    const where = sizeName(p.width);
    const counts = p.rounds.map((r) => within(s.hits, r.t0, r.t1));
    const best = Math.min(...counts);
    said.push(where + " bursts started " + counts.join("/") + " checks");
    for (const r of p.rounds) {
      const bad = r.codes.filter((c) => c !== 200).length;
      if (bad) wrong.push(where + ": " + bad + " of 6 reads in a burst were not answered 200 (" + r.codes.join(",") + ")");
      const odd = r.shapes.filter((x) => x !== "master,stillRunning,routines/7");
      if (odd.length) wrong.push(where + ": a read answered " + odd[0] + ", not master,stillRunning,routines/7");
    }
    if (best > MOST) wrong.push(where + ": the best of three bursts of six reads started " + best + " autopilot show processes (" + counts.join(", ") + "), more than " + MOST + " (server/modules/autopilot/autopilot.service.ts readAutopilot)");
    if (p.lone.code !== 200) wrong.push(where + ": a lone read was answered " + p.lone.code);
    else if (within(s.hits, p.lone.t0, p.lone.t1) < 1) wrong.push(where + ": a lone read in the quiet started no check of its own: it was answered from a stored answer");
  }
  if (wrong.length) return broken([...new Set(wrong)].join("; "));
  return held("six reads at once were answered 200 with the same fields and, at best, " + said.join("; ") + " (at most " + MOST + "), and a lone read started its own check");
});
