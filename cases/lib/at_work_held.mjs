// at_work_held.mjs — the master-off walk the At work held-look cases share (cases/atwork/).
//   walkHeld(reads, {master, arg}) -> {ran, probes}   At work walked at 1440x900 and 390x844 in light and dark, GET /api/autopilot answered with
//     the given master and seven routines (bug-hunters on:true, bug-fixers on:false, heals and optimizations on:null, the rest on:true; every one
//     running 2 with the same next run). `reads` is a plain function run in the page as reads(ctx, arg) and returning an object with `probe`.
//     ctx: {rows, leaves(row), visible(el), contrastOf(el), base}. base holds width, theme, served (the master the page was really answered) and rows.
//   notRun(ran, probes, master) -> the reason the walk gave no usable readings, or null
import { webWalk } from "./web_walk.mjs";
import { tailOf } from "./at_work_reads.mjs";

export const where = (p) => (p.width < 700 ? "390 wide" : "1440 wide") + ", " + p.theme;
const NEXT = "2030-01-07T09:00:00.000Z";
const KEYS = ["bug-hunters", "bug-fixers", "test-suite", "rnd-scouts", "optimizations", "housekeeping", "heals"];
const ON = { "bug-hunters": true, "bug-fixers": false, heals: null, optimizations: null };
export const picture = (master) => ({
  master, stillRunning: 3,
  routines: KEYS.map((key) => {
    const on = key in ON ? ON[key] : true;
    return { key, name: key, on, effective: master && on === true, running: 2, next: NEXT };
  }),
});

// Runs in the page. Everything it needs is inside it.
async function setup({ src, arg }) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const round = (n) => Math.round(n * 100) / 100;
  for (let i = 0; i < 80 && !document.querySelector("[data-autopilot-routine]"); i += 1) await sleep(100);
  await sleep(500);
  const served = await fetch("/api/autopilot").then((r) => r.json().then((b) => b.master, () => "bad"), () => "abort");
  const theme = document.documentElement.classList.contains("dark") ? "dark" : "light";
  const rows = [...document.querySelectorAll("[data-autopilot-routine]")];
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return [0, 0, 0, 0];
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return [p[0], p[1], p[2], p[3] === undefined || Number.isNaN(p[3]) ? 1 : p[3]];
  };
  const mix = (top, under, a) => top.map((v, i) => (i < 3 ? v * a + under[i] * (1 - a) : 1));
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const contrastOf = (el) => {
    let opacity = 1; let node = el; const stack = [];
    while (node && node.nodeType === 1) { const cs = getComputedStyle(node); opacity *= Number(cs.opacity); stack.push(parse(cs.backgroundColor)); node = node.parentElement; }
    let bg = [255, 255, 255, 1];
    for (let i = stack.length - 1; i >= 0; i -= 1) if (stack[i][3] > 0) bg = mix(stack[i], bg, stack[i][3]);
    const fg = parse(getComputedStyle(el).color);
    return round(ratio(mix(fg, bg, fg[3] * opacity), bg));
  };
  const leaves = (row) => [...row.querySelectorAll("*")].filter((e) => e.children.length === 0 && (e.textContent || "").trim());
  const visible = (el) => { const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); return b.width > 0 && b.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
  const base = { width: innerWidth, theme, served, rows: rows.length };
  return new Function("ctx", "arg", "return (" + src + ")(ctx, arg)")({ rows, leaves, visible, contrastOf, base }, arg);
}

function collect(value, into) {
  if (value === null || typeof value !== "object") return;
  if (typeof value.probe === "string") into.push(value);
  for (const inner of Object.values(value)) collect(inner, into);
}

export async function walkHeld(reads, { master, arg = null }) {
  const run = "async ({page}) => page.evaluate(" + setup.toString() + ", " + JSON.stringify({ src: reads.toString(), arg }) + ")";
  const spec = { app: "cloudcli", sizes: ["desktop", "phone"], themes: ["light", "dark"],
    steps: [{ fake: "/api/autopilot", answer: 200, body: picture(master) }, { open: "atwork" }, { step: "read", run }] };
  const ran = await webWalk(["run", "-"], { input: JSON.stringify(spec), timeoutMs: 230000 });
  const probes = [];
  for (const line of String(ran.stdout).split("\n")) { try { collect(JSON.parse(line), probes); } catch { continue; } }
  return { ran, probes };
}

export function notRun(ran, probes, master) {
  if (probes.length < 4) return "the walk gave " + probes.length + " of 4 readings (exit " + ran.status + "): " + tailOf(ran);
  const off = probes.find((p) => p.served !== master || p.rows < 7);
  return off ? where(off) + ": the faked /api/autopilot answered master " + off.served + " with " + off.rows + " rows" : null;
}