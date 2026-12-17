// protects: /opt/eis-app/walk/screens.toml, /opt/eis-app/walk/app.mjs
// writes: none
//
// Each schedule variant of Restorly's walk dictionary is a full load of /?sched=<v>#sched=<v>, so the schedule mounts with the
// seed in place. One fresh walk per entry, a real job given, reads the visible data-screen-label marks, the pressed/selected/
// checked controls, the headings and the schedule's eyebrow (its first line, up to the first ·): a variant reading exactly
// what the plain schedule reads was not drawn. focus is exempt (the app marks it only when the open job has a visit in the
// shown week, which no fixed job promises); agenda must also read something day does not.
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { endCase, readWalk, webWalk } from "../lib/web_walk.mjs";

const RCURL = "/opt/eis-app/scripts/rcurl.sh";
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
const firstLine = (s) => String(s || "").trim().split("\n")[0].slice(0, 240);

function run(cmd, args, env, timeout) {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd: os.homedir(), env, timeout, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
      resolve({ code: error ? (typeof error.code === "number" ? error.code : String(error.code)) : 0, stdout: String(stdout || ""), stderr: String(stderr || "") });
    });
  });
}

function walkOne(out, screen, extra, probe) {
  const file = path.join(out, screen + ".json");
  writeFileSync(file, JSON.stringify({ app: "restorly", timeout_ms: 90000, ...extra, steps: [{ open: screen }, { step: "seen", run: probe }] }));
  return webWalk(["run", file, "--out", path.join(out, screen)], { env: { WEB_WALK_OUT: out }, timeoutMs: 115000 });
}


const VARIANTS = ["day", "agenda", "all", "empty", "subs", "focus", "map"];
const PROBE = "async ({page}) => { await page.waitForTimeout(1500); return await page.evaluate(() => { const vis = (e) => !!e.offsetParent; const m = document.querySelector('[data-screen-label=\"Schedule\"]'); return { marks: [...document.querySelectorAll('[data-screen-label]')].filter(vis).map((e) => e.getAttribute('data-screen-label')).sort(), on: [...document.querySelectorAll('[aria-pressed=\"true\"],[aria-selected=\"true\"],[aria-checked=\"true\"]')].filter(vis).map((e) => (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 30)), heads: [...document.querySelectorAll('h1,h2,h3,h4,[role=heading]')].filter(vis).map((e) => e.textContent.trim().slice(0, 30)), eyebrow: m ? m.innerText.trim().split('\\n')[0].split('·')[0].trim().slice(0, 40) : null }; }); }";

runCase(async () => {
  const jobs = await run(RCURL, ["/api/eis/jobs"], process.env, 30000);
  const job = (jobs.stdout.match(UUID) || [])[0];
  if (!job) return cannotRun("rcurl.sh /api/eis/jobs listed no job: " + firstLine(jobs.stderr || jobs.stdout));
  const out = mkdtempSync(path.join(os.tmpdir(), "case-restorly-sched-variants-"));
  try {
    const all = ["schedule", ...VARIANTS];
    const ran = await Promise.all(all.map((s) => walkOne(out, s, { with: { job } }, PROBE)));
    const reading = ran.map((r, i) => readWalk(r, all[i]));
    const unjudged = reading.find((r) => r && r.verdict === "cannotRun");
    if (unjudged) return endCase(unjudged);
    if (reading[0]) return broken("schedule itself failed: " + firstLine(reading[0].why));
    const seen = ran.map((r) => JSON.stringify(r.answer.read && r.answer.read.seen) ?? "nothing");
    const plain = seen[0];
    const wrong = [];
    for (let i = 1; i < all.length; i++) {
      if (reading[i]) { wrong.push(all[i] + " failed: " + firstLine(reading[i].why)); continue; }
      if (all[i] !== "focus" && seen[i] === plain) wrong.push(all[i]);
    }
    const day = all.indexOf("day"), agenda = all.indexOf("agenda");
    if (!reading[day] && !reading[agenda] && seen[day] === seen[agenda]) wrong.push("agenda reads exactly what day reads");
    if (wrong.length) return broken("these variants answered reached yet read exactly what the plain schedule reads (" + plain.slice(0, 160) + "): " + wrong.join(", "));
    return held("job " + job + ": every variant answered ok; day, agenda, all, empty, subs and map each read something the plain schedule does not, and agenda something day does not");
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
