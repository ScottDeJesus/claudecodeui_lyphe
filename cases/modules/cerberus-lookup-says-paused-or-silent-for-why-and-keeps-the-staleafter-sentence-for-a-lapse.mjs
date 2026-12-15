// protects: server/modules/cerberus/read-model/lookup.ts, src/modules/cerberus/sheet/LookupMoment.tsx, server/shared/cerberus-types.ts, src/shared/cerberus-types.ts, server/modules/cerberus/MANUAL.md
// writes: none
//
// A Cerberus lookup of a moment that is stale only because the node's warden was restarting for an update (a recorded
// pause in cerberus.db's `updates`/`update_steps`) must say so: the read carries a field naming why it is stale
// (lapse | silent | paused), the History look-up card draws the paused glyph and never "the last one was older than
// <staleAfter>", a silent answer never says "older than" either, and a true lapse still does. The case finds, read-only,
// a live check whose lookup inside a recorded pause answers verdict `stale` with status `paused`, then makes the History
// card read that check at that moment (the page's own check-detail request is sent to it), and twice more with the same
// real answer turned into a silent one and a lapse one (the reason field the server uses, else `staleReason`). Both type
// copies must name the three reasons in CerberusLookup, and MANUAL.md a line naming lapse, silent and paused.
// Before the cure: no field, every stale answer printed the staleAfter sentence with the unknown glyph (measured 2026-12-14).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { webWalk } from "../lib/web_walk.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const SIZES = [[1440, 900], [390, 844]];
const PAUSE_CUT_MS = 90000;
const OLDER = /older than/i;

const PAUSES_PY = [
  "import sqlite3, json, sys",
  "c = sqlite3.connect('file:' + sys.argv[1] + '?mode=ro', uri=True)",
  "rows = c.execute(\"select u.node, min(s.at), u.ended_at from updates u join update_steps s on s.update_id = u.id and s.step = 'restarting' group by u.id order by min(s.at) desc\").fetchall()",
  "print(json.dumps(rows))",
].join("\n");

function pauses() {
  const db = process.env.CERBERUS_DB_PATH || path.join(os.homedir(), ".cloudcli", "cerberus.db");
  const rows = JSON.parse(execFileSync("python3", ["-I", "-c", PAUSES_PY, db], { encoding: "utf8", timeout: 30000 }));
  return rows.map(([node, from, ended]) => {
    const to = Math.min(ended ?? from + PAUSE_CUT_MS, from + PAUSE_CUT_MS);
    const span = Math.max(to - from, 2);
    return { node, moments: [Math.floor(from + span * 0.25), Math.floor(from + span * 0.75)] };
  });
}

// Runs in the walk with Playwright's page, on the Cerberus page.
async function probe(page, { pauses, w }) {
  const out = { probe: "lookup-why", w };
  const KNOWN = ["node", "check", "at", "value", "resultAt", "mute", "verdict", "status"];
  let auth = null;
  page.on("request", (r) => { const a = r.headers().authorization; if (a && r.url().includes("/api/")) auth = a; });
  const origin = new URL(page.url()).origin;
  const historyTab = page.getByRole("tab", { name: "History", exact: true }).first();
  const otherTab = page.getByRole("tab", { name: /^Fleet/ }).first(); // Cerberus's own Fleet view: leaving it unmounts History
  try { await historyTab.click({ timeout: 15000 }); } catch (e) { out.error = "no History tab: " + String(e.message).split("\n")[0]; return out; }
  await page.waitForTimeout(2500);
  if (!auth) { out.error = "the page sent no authorized /api/ request"; return out; }
  const ask = async (p) => { const r = await page.request.get(origin + p, { headers: { authorization: auth } }); if (!r.ok()) throw new Error(p + " answered " + r.status()); return r.json(); };
  const index = await ask("/api/cerberus/checks");
  let found = null; let asked = 0;
  outer: for (const p of pauses) {
    const cs = index.filter((c) => c.node === p.node);
    for (const at of p.moments) {
      for (let i = 0; i < cs.length; i += 25) {
        const answers = await Promise.all(cs.slice(i, i + 25).map((c) => ask("/api/cerberus/lookup?node=" + encodeURIComponent(c.node) + "&key=" + encodeURIComponent(c.key) + "&at=" + at).catch(() => null)));
        asked += answers.length;
        const hit = answers.find((a) => a && a.verdict === "stale" && a.status === "paused");
        if (hit) { found = hit; break outer; }
        if (asked > 900) break outer;
      }
    }
  }
  out.asked = asked;
  if (!found) { out.error = "no lookup inside the " + pauses.length + " recorded pauses answered stale/paused (" + asked + " asked)"; return out; }
  out.target = { node: found.node, key: found.check, at: found.at };
  out.field = Object.keys(found).find((k) => !KNOWN.includes(k) && found[k] === "paused") ?? null;
  const field = out.field ?? "staleReason";
  // The app's service worker hides its requests from page.route, so the page's own fetch is wrapped. The History card
  // asks the detail of the check it chose; its answer comes back whole, with `lookup` replaced by the real stale/paused
  // answer found above, addressed to the asked check and moment (as is for paused, turned silent or lapse for the others).
  await page.evaluate(({ found, field }) => {
    const native = window.fetch.bind(window);
    window.__lookupWhy = { mode: null, served: 0 };
    window.fetch = async (input, init) => {
      const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(raw, location.href);
      const mode = window.__lookupWhy.mode;
      const asked = /\/api\/cerberus\/checks\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(url.pathname);
      if (!mode || !asked) return native(input, init);
      const resp = await native(input, init);
      const json = await resp.json();
      if (json && json.lookup) {
        const askedAt = Number(url.searchParams.get("lookup"));
        const lookup = { ...found, node: decodeURIComponent(asked[1]), check: decodeURIComponent(asked[2]) + "/" + decodeURIComponent(asked[3]), at: Number.isFinite(askedAt) && askedAt > 0 ? askedAt : json.lookup.at };
        if (mode !== "paused") { lookup.status = "unknown"; lookup[field] = mode; }
        json.lookup = lookup;
      }
      window.__lookupWhy.served += 1;
      return new Response(JSON.stringify(json), { status: resp.status, headers: { "content-type": "application/json" } });
    };
  }, { found, field });
  const served = () => page.evaluate(() => window.__lookupWhy.served);
  const setMode = (m) => page.evaluate((m) => { window.__lookupWhy.mode = m; }, m);
  const readCard = () => page.evaluate(() => {
    const panel = document.querySelector('[role=tabpanel][aria-label="History"]') || document.body;
    for (const live of panel.querySelectorAll("[aria-live]")) {
      const glyph = live.querySelector("span[data-tone]"); const p = live.querySelector("p");
      if (glyph && p) return { sentence: p.textContent.trim(), glyph: glyph.getAttribute("data-tone") + "|" + glyph.innerHTML };
    }
    return null;
  });
  out.cards = {};
  for (const m of ["lapse", "paused", "silent"]) {
    await otherTab.click({ timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(500);
    await setMode(m); const before = await served();
    await historyTab.click({ timeout: 10000 });
    const until = Date.now() + 15000;
    while ((await served()) === before && Date.now() < until) await page.waitForTimeout(250);
    await page.waitForTimeout(2000);
    out.cards[m] = (await served()) === before ? null : await readCard();
    if (!out.cards[m]) out.why = await page.evaluate(() => (document.querySelector('[role=tabpanel][aria-label="History"]')?.textContent || "").slice(0, 200));
  }
  return out;
}

function find(value) {
  if (value === null || typeof value !== "object") return null;
  if (value.probe === "lookup-why") return value;
  for (const inner of Object.values(value)) { const f = find(inner); if (f) return f; }
  return null;
}

function typeBody(rel) {
  const code = fs.readFileSync(path.join(ROOT, rel), "utf8");
  const m = /export type CerberusLookup = \{[\s\S]*?\n\};/.exec(code);
  return m ? m[0] : null;
}

runCase(async () => {
  const wrong = [];
  const noReason = [];
  for (const rel of ["server/shared/cerberus-types.ts", "src/shared/cerberus-types.ts"]) {
    const body = typeBody(rel);
    if (body === null) return cannotRun(rel + ": no `export type CerberusLookup = {…};` found");
    if (!(/'lapse'/.test(body) && /'silent'/.test(body) && /'paused'/.test(body))) noReason.push(rel);
  }
  if (noReason.length) wrong.push(noReason.join(" + ") + ": CerberusLookup names no stale reason");
  const manual = fs.readFileSync(path.join(ROOT, "server/modules/cerberus/MANUAL.md"), "utf8").split("\n");
  if (!manual.some((l) => /\blapse\b/.test(l) && /\bsilent\b/.test(l) && /\bpaused\b/.test(l))) wrong.push("server/modules/cerberus/MANUAL.md: no lapse/silent/paused line");
  let windows;
  try { windows = pauses(); } catch (e) { return cannotRun("cerberus.db's pauses could not be read: " + String(e.message).split("\n")[0]); }
  if (!windows.length) return cannotRun("cerberus.db records no warden-update pause to look up");
  const client = new Map(); // what failed -> the sizes it failed at
  for (const [w, h] of SIZES) {
    const run = "async ({page}) => (" + probe.toString() + ")(page, " + JSON.stringify({ pauses: windows, w }) + ")";
    const walk = { app: "cloudcli", sizes: [{ width: w, height: h }], steps: [{ open: "cerberus" }, { wait: 1500 }, { step: "lookup-why-" + w, run }] };
    const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), timeoutMs: 240000 });
    let got = null;
    for (const line of String(ran.stdout).split("\n").reverse()) { try { got = find(JSON.parse(line)); } catch { continue; } if (got) break; }
    if (!got) return cannotRun("the walk at " + w + "x" + h + " gave no reading (exit " + ran.status + "): " + (String(ran.stdout) + String(ran.stderr)).trim().split("\n").slice(-2).join(" ").slice(0, 300));
    if (got.error) return cannotRun(w + "x" + h + ": " + got.error);
    if (w === SIZES[0][0] && got.field === null) wrong.push("server/modules/cerberus/read-model/lookup.ts: no stale reason on a stale/paused answer (" + got.target.key + ")");
    const c = got.cards;
    if (!c.lapse || !c.paused || !c.silent) return cannotRun(w + "x" + h + ": the History look-up card drew no answer (" + JSON.stringify(c).slice(0, 120) + "; " + (got.why ?? "") + ")");
    const fails = [];
    if (OLDER.test(c.paused.sentence)) fails.push("paused says older-than");
    if (c.paused.glyph === c.lapse.glyph) fails.push("paused glyph = lapse glyph");
    if (OLDER.test(c.silent.sentence)) fails.push("silent says older-than");
    if (!OLDER.test(c.lapse.sentence)) fails.push("lapse lost older-than");
    for (const f of fails) client.set(f, [...(client.get(f) ?? []), w + "x" + h]);
  }
  if (client.size) {
    const bySizes = new Map();
    for (const [f, sizes] of client) { const k = sizes.join("+"); bySizes.set(k, [...(bySizes.get(k) ?? []), f]); }
    for (const [sizes, fs_] of bySizes) wrong.push("src/modules/cerberus/sheet/LookupMoment.tsx at " + sizes + ": " + fs_.join(", "));
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("the lookup names why a moment is stale in both type copies and the MANUAL; at 1440x900 and 390x844 a paused moment draws the paused glyph, a silent one no staleAfter sentence, and a lapse keeps it");
});
