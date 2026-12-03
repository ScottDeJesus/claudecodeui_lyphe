// protects: src/shared/ui/Tooltip.tsx, src/modules/project-workspace/places/PlacesRail.tsx, src/modules/accounts/UsageRing.tsx, src/modules/sidebar/SidebarSessionItem.tsx, src/modules/station/StationStage.tsx
// writes: none
//
// The shared Tooltip placed a "right" bubble at the press's right edge + 8 px and a "bottom" one centred under it, and never
// measured the bubble against the window: on a phone the places drawer (216 px of a 390 px screen) opened its head label
// "Hide the navigation · Auto" past the right edge, cut. This case walks the signed-in app at 1440x900 and 390x844: it opens
// the places drawer (the Menu press on a phone, the standing rail at a desk) and rests the mouse on every button of it
// (PlacesRail.tsx: the head, each place, each act, her door, Show/Hide names), then mounts the live Tooltip.tsx from the dev
// client at the window's edges with the props its callers pass — UsageRing.tsx (right, wrapping caption), SidebarSessionItem.tsx
// (right, a 10 px mark), StationStage.tsx's clear button (bottom, showOnFocus, at the head's right end), PlacesRail.tsx's head
// (right, showOnFocus) and a left label at the left edge — and hovers each. Every label shown must lie wholly inside the
// window, not overflow its own box, and keep its arrow within 14 px of the press. A BROKEN line names each place that fails.
// The mounted harness is unmounted and removed before the walk ends; nothing is written.

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { webWalk } from "../lib/web_walk.mjs";

const probe = String(async ({ page }) => {
  const SETTLE = 900;
  const HARNESS = [
    { id: "usage", file: "UsageRing", position: "right", className: "w-max max-w-44 whitespace-normal", content: "Five-hour window · 42% used · resets at 18:00", x: -40, y: 200, size: 32 },
    { id: "session", file: "SidebarSessionItem", position: "right", content: "Session needs attention", x: -14, y: 300, size: 10 },
    { id: "clear", file: "StationStage clear", position: "bottom", showOnFocus: true, content: "Clear the panel", x: -44, y: 12, size: 32 },
    { id: "head", file: "rail head", position: "right", showOnFocus: true, content: "Hide the navigation · Auto", x: -40, y: 400, size: 32 },
    { id: "left", file: "left edge", position: "left", content: "A left label at the left edge", x: 4, y: 500, size: 32 },
  ];
  await page.waitForTimeout(1500);
  const vp = await page.evaluate(() => [innerWidth, innerHeight]);
  const out = { probe: "tooltip-edge", w: vp[0], h: vp[1], opened: "none", rail: [], harness: [], error: null };
  const measure = () => page.evaluate(() => {
    const all = Array.from(document.querySelectorAll(".vv-tooltip"));
    const b = all[all.length - 1];
    if (!b) return { shown: false };
    const r = b.getBoundingClientRect();
    const a = b.querySelector(".vv-tooltip__arrow");
    const ar = a ? a.getBoundingClientRect() : null;
    return { shown: true, text: (b.textContent || "").trim().slice(0, 80), l: r.left, r: r.right, t: r.top, b: r.bottom, sw: b.scrollWidth, cw: b.clientWidth,
      arrow: ar ? { x: (ar.left + ar.right) / 2, y: (ar.top + ar.bottom) / 2 } : null };
  });
  const hoverRead = async (loc) => {
    const box = await loc.boundingBox();
    if (!box || box.width === 0 || box.height === 0) return null;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(SETTLE);
    return { box, seen: await measure() };
  };
  try {
    const menus = page.locator("[data-places-menu]");
    let menu = null;
    const nm = await menus.count();
    for (let i = 0; i < nm; i++) if (await menus.nth(i).isVisible()) { menu = menus.nth(i); break; }
    if (menu) { await menu.click(); await page.waitForTimeout(SETTLE); out.opened = "menu"; } else out.opened = "standing";
    const heads = page.locator("[data-places-rail-head]");
    let head = null;
    const nh = await heads.count();
    for (let i = 0; i < nh; i++) if (await heads.nth(i).isVisible()) { head = heads.nth(i); break; }
    if (!head) { out.error = "no visible places rail head after opening by " + out.opened; return out; }
    const buttons = head.locator("xpath=ancestor::*[@aria-label][1]").locator("button");
    const nb = Math.min(await buttons.count(), 40);
    for (let i = 0; i < nb; i++) {
      const btn = buttons.nth(i);
      if (!(await btn.isVisible())) continue;
      const isHead = (await btn.getAttribute("data-places-rail-head")) !== null;
      const label = (await btn.getAttribute("aria-label")) || "";
      let got = await hoverRead(btn);
      // A head that showed nothing is hovered once more from beside it: a rest that met a redraw of the rail opens no label.
      if (got && isHead && !got.seen.shown) { await page.mouse.move(got.box.x + got.box.width + 4, got.box.y + got.box.height + 30); await page.waitForTimeout(300); got = await hoverRead(btn); }
      if (got) out.rail.push({ head: isHead, label: label.slice(0, 60), box: got.box, seen: got.seen });
    }
    await page.mouse.move(1, 1);
    const made = await page.evaluate(async (cases) => {
      try {
        const src = await (await fetch("/src/shared/ui/Tooltip.tsx")).text();
        const m = src.match(/["'](\/node_modules\/\.vite\/deps\/react\.js\?v=[^"']+)["']/);
        if (!m) return "the served Tooltip.tsx names no prebundled react";
        const R = await import(m[1]);
        const React = R.default || R;
        const mainSrc = await (await fetch("/src/main.tsx")).text();
        const cm = mainSrc.match(/["'](\/node_modules\/\.vite\/deps\/react-dom_client\.js\?v=[^"']+)["']/);
        if (!cm) return "the served main.tsx names no prebundled react-dom/client";
        const C = await import(cm[1]);
        const createRoot = C.createRoot || (C.default && C.default.createRoot);
        const T = await import("/src/shared/ui/Tooltip.tsx");
        const host = document.createElement("div");
        host.setAttribute("data-tooltip-edge-case", "");
        host.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483000";
        document.body.appendChild(host);
        const W = innerWidth;
        const kids = cases.map((c) => React.createElement("div", { key: c.id, style: { position: "fixed", left: (c.x < 0 ? W + c.x : c.x) + "px", top: c.y + "px", pointerEvents: "auto" } },
          React.createElement(T.Tooltip, { position: c.position, showOnFocus: Boolean(c.showOnFocus), className: c.className || "", content: c.content },
            React.createElement("button", { type: "button", "data-tooltip-edge": c.id, style: { display: "block", width: c.size + "px", height: c.size + "px", padding: 0, border: 0, background: "#888" } }))));
        const root = createRoot(host);
        root.render(React.createElement(React.Fragment, null, kids));
        window.__tooltipEdgeCase = { root, host };
        return "";
      } catch (e) { return "the harness would not mount: " + String((e && e.message) || e).slice(0, 200); }
    }, HARNESS);
    if (made) { out.error = made; return out; }
    await page.waitForTimeout(500);
    for (const c of HARNESS) {
      const got = await hoverRead(page.locator('[data-tooltip-edge="' + c.id + '"]'));
      out.harness.push({ id: c.id, file: c.file, position: c.position, box: got ? got.box : null, seen: got ? got.seen : { shown: false } });
      await page.mouse.move(innerWidthHalf(vp), 1);
      await page.waitForTimeout(200);
    }
  } catch (e) {
    out.error = String((e && e.message) || e).slice(0, 240);
  } finally {
    await page.evaluate(() => { const k = window.__tooltipEdgeCase; if (k) { k.root.unmount(); k.host.remove(); delete window.__tooltipEdgeCase; } }).catch(() => {});
  }
  return out;
  function innerWidthHalf(v) { return Math.round(v[0] / 2); }
});

const walk = { app: "cloudcli", sizes: ["desktop", "phone"], steps: [{ open: "rnd" }, { step: "tooltip-edge", run: probe }] };
const WANT = ["1440x900", "390x844"];
const ARROW_REACH = 14;

function collect(value, out) {
  if (value === null || typeof value !== "object") return out;
  if (value.probe === "tooltip-edge") { out.push(value); return out; }
  for (const inner of Object.values(value)) collect(inner, out);
  return out;
}

function judge(seen, box, W, H) {
  if (!seen || !seen.shown) return ["no label"];
  const fails = [];
  if (seen.l < -0.5 || seen.r > W + 0.5) fails.push("x" + Math.round(seen.l) + "-" + Math.round(seen.r));
  if (seen.t < -0.5 || seen.b > H + 0.5) fails.push("y" + Math.round(seen.t) + "-" + Math.round(seen.b));
  if (seen.sw > seen.cw + 1) fails.push("text " + seen.sw + ">" + seen.cw + "px");
  if (!seen.arrow) fails.push("no arrow");
  else {
    const dx = Math.max(box.x - seen.arrow.x, 0, seen.arrow.x - box.x - box.width);
    const dy = Math.max(box.y - seen.arrow.y, 0, seen.arrow.y - box.y - box.height);
    if (dx > ARROW_REACH || dy > ARROW_REACH) fails.push("arrow " + Math.round(Math.max(dx, dy)) + "px off");
  }
  return fails;
}

// The kit keeps about 400 characters of the verdict, so each failing place is named once, the drawer's first, with the
// sizes it fails at and its first reading: "PlacesRail.tsx head: 390x844 x223-496".
runCase(async () => {
  const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), timeoutMs: 260000 });
  const readings = [];
  for (const line of String(ran.stdout).split("\n")) { try { collect(JSON.parse(line), readings); } catch { continue; } }
  const bySize = new Map(readings.map((r) => [r.w + "x" + r.h, r]));
  const missing = WANT.filter((size) => !bySize.has(size));
  if (missing.length) return cannotRun("the walk gave no reading at " + missing.join(", ") + " (exit " + ran.status + "): " + (String(ran.stdout) + String(ran.stderr)).trim().split("\n").slice(-2).join(" ").slice(0, 300));
  const errs = WANT.filter((s) => bySize.get(s).error).map((s) => s + ": " + bySize.get(s).error);
  if (errs.length) return cannotRun(errs.join("; "));
  const places = new Map();
  const note = (place, size, why) => { if (!places.has(place)) places.set(place, []); places.get(place).push(size + " " + why); };
  const counts = [];
  for (const size of WANT) {
    const r = bySize.get(size);
    const head = r.rail.find((x) => x.head);
    if (!head) note("PlacesRail.tsx head", size, "not hovered");
    else { const f = judge(head.seen, head.box, r.w, r.h); if (f.length) note("PlacesRail.tsx head", size, f.join(",")); }
    const others = r.rail.filter((x) => !x.head && x.seen.shown);
    const bad = others.map((x) => judge(x.seen, x.box, r.w, r.h)).filter((f) => f.length);
    if (bad.length) note("PlacesRail.tsx buttons", size, bad.length + "/" + others.length + " " + bad[0].join(","));
    counts.push(size + " " + others.length + "+head rail labels");
    for (const x of r.harness) {
      const place = "Tooltip.tsx as " + x.file;
      if (!x.box) { note(place, size, "no press"); continue; }
      const f = judge(x.seen, x.box, r.w, r.h);
      if (f.length) note(place, size, f.join(","));
    }
  }
  if (places.size) return broken([...places].sort((a, b) => Number(!a[0].startsWith("PlacesRail")) - Number(!b[0].startsWith("PlacesRail"))).map(([place, list]) => place + ": " + list.join("; ")).join(" | "));
  return held("at 1440x900 and 390x844 (" + counts.join(", ") + ", drawer opened by " + WANT.map((s) => bySize.get(s).opened).join("/") + ") every places label and the Tooltip at each window edge with UsageRing, SidebarSessionItem, StationStage clear, head and left-side props lies inside the window, uncut, its arrow at its press");
});
