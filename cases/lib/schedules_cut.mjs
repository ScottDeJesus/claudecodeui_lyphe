// schedules_cut.mjs — the walk the Schedules "cut off words" cases share (cases/schedulelist/).
//   walkSchedules() -> {probes, why}   the app "cloudcli" walked at 1440x900 and 390x844 with GET /api/schedules answered with three cron jobs whose
//     name, purpose, Where path, owner line and schedule line are each far wider than a phone (and than the desk's list column). Every probe is
//     {probe:"sched", width, desk, items:[{surface, kind, job, text, raw, marked, off}]}: one item per visible element whose own text holds one of the
//     jobs' words. surface: "row" (the phone list's ScheduleRow), "column" (the desk's list column), "detail" (the desk's opened job).
//     raw is how many px its own box or an ancestor's clip hides (overflow hidden or clip, an ellipsis, a line clamp) — the data-cut mark is NOT
//     read into it; marked says whether it or an ancestor carries data-cut="intended"; off is how far it runs past the screen's edge.
//   cutsOf(probe, surface, {meant}) -> the BROKEN phrases for that surface: cut with no mark (or, when meant is false, cut at all), or past the edge.
import { webWalk } from "./web_walk.mjs";

const ONE = (i) => ({
  name: "Zephyr job " + i + ": back up the plan-run records hourly into a long backups directory and never overwrite what an earlier run left there for the next reader",
  purpose: "Zephyr purpose " + i + ": keeps a copy of every plan run's records so that a bad night can be read back later, and says in a long sentence why it exists at all",
  where: "zephyr-where-tail-" + i + "-that-must-read-whole.log",
  owner: "zephyr-owner-account",
  source: "zephyr-source-" + i + "-the-crontab-file-it-lives-in",
  schedule: "Zephyr schedule " + i + " every five minutes past the hour on every weekday of the long year",
});
export const JOBS = [1, 2, 3].map(ONE);

const NOW = new Date().toISOString();
const job = (j, i) => ({
  id: "cron:user:zephyr" + i, kind: "cron", name: j.name, purpose: j.purpose, tags: [], owner: j.owner, origin: "user", expression: "*/5 * * * *",
  scheduleText: j.schedule, command: "/usr/local/bin/zephyr-" + i, logPath: "/home/" + j.owner + "/.claude/backups/zephyr-where-runner-" + i + "/" + j.where,
  state: i === 0 ? "failed" : "ok", drift: "none", driftDetail: null, lastRunAt: NOW, lastResult: "ok", nextRunAt: NOW, note: null, source: j.source, trackedAt: NOW, updatedAt: NOW,
});
const SNAPSHOT = { readAt: NOW, jobs: JOBS.map(job), lastSync: { ranAt: NOW, ok: true, error: null, seen: 3, adopted: 0, missing: 0, changed: 0, ms: 5 } };

// Runs in the page. Everything it needs is inside it.
async function measure(arg) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const round = (n) => Math.round(n * 10) / 10;
  const own = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").replace(/\s+/g, " ").trim();
  const visible = (e) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
  const clips = (cs) => (/^(hidden|clip)$/.test(cs.overflowX) ? 1 : 0) | (/^(hidden|clip)$/.test(cs.overflowY) ? 2 : 0);
  const rawCut = (e) => {
    let worst = 0;
    const mine = getComputedStyle(e);
    if (clips(mine) & 1 && e.scrollWidth - e.clientWidth > 1) worst = Math.max(worst, e.scrollWidth - e.clientWidth);
    if (clips(mine) & 2 && e.scrollHeight - e.clientHeight > 1) worst = Math.max(worst, e.scrollHeight - e.clientHeight);
    const r = e.getBoundingClientRect();
    for (let a = e.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const cs = getComputedStyle(a);
      const b = a.getBoundingClientRect();
      if (clips(cs) & 1) worst = Math.max(worst, r.right - b.right, b.left - r.left);
      if (/^(auto|scroll)$/.test(cs.overflowY)) break;
      if (clips(cs) & 2) worst = Math.max(worst, r.bottom - b.bottom, b.top - r.top);
    }
    return worst > 1 ? round(worst) : 0;
  };
  const classify = (t) => {
    for (let i = 0; i < arg.jobs.length; i += 1) {
      const j = arg.jobs[i];
      for (const kind of ["name", "purpose", "where", "source", "schedule"]) if (t.includes(j[kind])) return { kind: kind === "source" ? "owner" : kind, job: i };
    }
    return null;
  };
  const read = () => {
    const items = [];
    for (const e of document.body.querySelectorAll("*")) {
      const t = own(e);
      if (!t || !visible(e)) continue;
      const c = classify(t);
      if (!c) continue;
      const surface = e.closest("[data-schedules-list]") ? "column" : e.closest("[data-schedules-desk]") ? "detail" : "row";
      const r = e.getBoundingClientRect();
      items.push({ surface, kind: c.kind, job: c.job, text: t.slice(0, 48), raw: rawCut(e), marked: !!e.closest('[data-cut="intended"]'), off: Math.max(0, round(Math.max(r.right - innerWidth, -r.left))) });
    }
    return items;
  };
  const have = (items) => arg.need.every((n) => items.filter((i) => i.surface === n.surface && i.kind === n.kind).length >= n.n);
  let items = read();
  for (let i = 0; i < 60 && !have(items); i += 1) { await sleep(100); items = read(); }
  await sleep(300);
  items = read();
  return { probe: "sched", width: innerWidth, desk: !!document.querySelector("[data-schedules-desk]"), have: have(items), items };
}

export async function walkSchedules() {
  const need = { 390: [{ surface: "row", kind: "name", n: 3 }, { surface: "row", kind: "purpose", n: 3 }, { surface: "row", kind: "where", n: 3 }, { surface: "row", kind: "owner", n: 3 }],
                 1440: [{ surface: "column", kind: "name", n: 3 }, { surface: "column", kind: "schedule", n: 3 }, { surface: "detail", kind: "name", n: 1 }, { surface: "detail", kind: "purpose", n: 1 }] };
  const stepCode = "async ({page}) => { const need = (await page.evaluate(() => innerWidth)) >= 1000 ? " + JSON.stringify(need[1440]) + " : " + JSON.stringify(need[390]) + "; return page.evaluate(" + measure.toString() + ", { jobs: " + JSON.stringify(JOBS) + ", need }); }";
  const steps = [{ fake: "/api/schedules", answer: 200, body: SNAPSHOT }, { open: "schedules" }, { wait: 800 }, { step: "sched", run: stepCode }];
  const ran = await webWalk(["run", "-"], { input: JSON.stringify({ app: "cloudcli", sizes: ["desktop", "phone"], steps }), timeoutMs: 230000 });
  const probes = [];
  const collect = (v) => { if (v === null || typeof v !== "object") return; if (v.probe === "sched") probes.push(v); for (const x of Object.values(v)) collect(x); };
  for (const line of String(ran.stdout).split("\n")) { try { collect(JSON.parse(line)); } catch { continue; } }
  const complete = probes.length >= 2 && probes.every((p) => p.have);
  if (complete) return { probes, why: null };
  const got = probes.map((p) => p.width + "px desk=" + p.desk + " have=" + p.have + " items=" + p.items.length).join("; ");
  const tail = String(ran.stderr || ran.stdout).trim().split("\n").slice(-3).join(" | ").slice(0, 300);
  return { probes, why: "the faked schedules did not show (saw " + (got || "no readings") + "; exit " + ran.status + "): " + tail };
}

// The cut words of one surface of one probe, as BROKEN phrases. meant: a cut with data-cut="intended" is allowed (the whole text is offered elsewhere);
// when it is false any cut counts, marked or not (nothing else on a phone's list shows the words).
export function cutsOf(probe, surface, sites, { meant }) {
  const out = [];
  for (const i of probe.items.filter((x) => x.surface === surface)) {
    const cut = i.raw > 0 && (!meant || !i.marked);
    if (cut || i.off > 1) out.push(probe.width + ": " + surface + " " + i.kind + " \"" + i.text + "\" is " + (cut ? "cut by " + i.raw + " px" + (i.marked ? " (marked meant, but nothing else shows it)" : " with no data-cut=intended") : "past the screen edge by " + i.off + " px") + " (" + (sites[i.kind] ?? surface) + ")");
  }
  return out;
}
