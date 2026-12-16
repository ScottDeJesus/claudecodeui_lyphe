// shape_fit.mjs — the app's own MarkdownBody (src/modules/chat/transcript/Markdown.tsx, served by Vite on the running dev client,
// sharing the app's one React and stylesheet) mounted in a host the width of a chat column, one markdown source per call, at one
// viewport size per page. Every text node inside a drawn shape frame is measured against the frame and against the nearest bordered
// box around it (its card): text that ends past either edge is clipped (the frame is overflow-hidden). Nothing is written; the host
// is removed.
//
//   const r = await fit(t, size, { markdown, kind: "before-after", frames: 1, places: [{ needle, place }] });
//   // { drawn, found: [place], clipped: [{ place, px, edge }] }   (CannotRun when the shape is not drawn or a needle is missing)

import { withPage } from "./app.mjs";
import { CannotRun } from "./case.mjs";

export const SIZES = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "390x844", width: 390, height: 844 },
];
const HOST = "case-shape-fit-host";
const firstLine = (e) => String(e?.message ?? e).split("\n")[0].slice(0, 200);

function mount(page, markdown) {
  return page.evaluate(async ({ host, md }) => {
    const src = await (await fetch("/src/modules/chat/transcript/Markdown.tsx")).text();
    const m = src.match(/["'](\/node_modules\/\.vite\/deps\/react\.js\?v=[^"']+)["']/);
    if (!m) return "Vite served Markdown.tsx with no shared react import";
    let clientUrl = null;
    for (const entry of ["/src/main.tsx", "/src/main.jsx", "/src/index.tsx"]) {
      const text = await fetch(entry).then((r) => (r.ok ? r.text() : ""), () => "");
      const c = text.match(/["'](\/node_modules\/\.vite\/deps\/react-dom[\w.]*client\.js\?v=[^"']+)["']/);
      if (c) { clientUrl = c[1]; break; }
    }
    if (!clientUrl) return "no app entry names react-dom/client's pre-bundled module";
    const [reactMod, clientMod, mdMod] = await Promise.all([import(m[1]), import(clientUrl), import("/src/modules/chat/transcript/Markdown.tsx")]);
    const React = reactMod.default ?? reactMod;
    const createRoot = (clientMod.default ?? clientMod).createRoot;
    if (!mdMod.MarkdownBody || !createRoot) return "MarkdownBody or react-dom's createRoot did not load";
    const el = document.createElement("div");
    el.id = host;
    el.style.cssText = "position:absolute;left:8px;top:8px;z-index:2147483000;background:var(--background,#fff);width:" + Math.min(window.innerWidth - 16, 760) + "px;";
    document.body.appendChild(el);
    const root = createRoot(el);
    window.__caseShapeFitRoot = root;
    root.render(React.createElement(mdMod.MarkdownBody, null, md));
    return "";
  }, { host: HOST, md: markdown });
}

function measure(page, kind, places) {
  return page.evaluate(({ host, kind, places }) => {
    const root = document.getElementById(host);
    const frames = [...root.querySelectorAll('[data-shape="' + kind + '"]')];
    const found = new Set();
    const clipped = new Map();
    const nodes = [];
    for (const frame of frames) {
      const fr = frame.getBoundingClientRect();
      const walker = document.createTreeWalker(frame, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = n.nodeValue || "";
        if (!text.trim()) continue;
        const hit = places.find((p) => text.includes(p.needle));
        if (!hit) continue;
        found.add(hit.place);
        const range = document.createRange();
        range.selectNodeContents(n);
        let right = -Infinity;
        for (const rect of range.getClientRects()) if (rect.width > 0) right = Math.max(right, rect.right);
        if (right === -Infinity) continue;
        let card = frame;
        for (let a = n.parentElement; a && a !== frame; a = a.parentElement) {
          if (a.classList.contains("vv-card") || parseFloat(getComputedStyle(a).borderTopWidth) > 0) { card = a; break; }
        }
        const cr = card.getBoundingClientRect();
        nodes.push({ place: hit.place, right: Math.round(right), card: card === frame ? "frame" : card.tagName + "." + String(card.className).slice(0, 30), cardRight: Math.round(cr.right), frameRight: Math.round(fr.right) });
        const byCard = right - cr.right;
        const byFrame = right - fr.right;
        const px = Math.round(Math.max(byCard, byFrame));
        if (px > 1) {
          const edge = byFrame > 1 ? "the frame's right edge" : "its card's right edge";
          const old = clipped.get(hit.place);
          if (!old || px > old.px) clipped.set(hit.place, { place: hit.place, px, edge });
        }
      }
    }
    return { drawn: frames.length, found: [...found], clipped: [...clipped.values()], nodes };
  }, { host: HOST, kind, places });
}

export async function fit(t, size, { markdown, kind, frames, places }) {
  const page = await withPage(t, { viewport: { width: size.width, height: size.height } });
  const why = await mount(page, markdown).catch((e) => firstLine(e));
  if (why) throw new CannotRun("could not mount MarkdownBody at " + size.name + ": " + why);
  const ready = await page.waitForFunction(({ host, kind, frames }) => document.getElementById(host)?.querySelectorAll('[data-shape="' + kind + '"]').length >= frames, { host: HOST, kind, frames }, { timeout: 15000 }).then(() => true, () => false);
  if (!ready) throw new CannotRun("MarkdownBody drew fewer than " + frames + " " + kind + " frame(s) at " + size.name + " — the fixture did not reach the shape");
  await page.waitForTimeout(400);
  const r = await measure(page, kind, places);
  await page.evaluate((host) => { window.__caseShapeFitRoot?.unmount(); document.getElementById(host)?.remove(); }, HOST);
  const missing = places.filter((p) => !r.found.includes(p.place)).map((p) => p.place);
  if (missing.length) throw new CannotRun("the drawn " + kind + " frame holds no text for " + missing.join(", ") + " at " + size.name);
  return r;
}

/** One case body: every (fixture, size) measured, every clipped place named. */
export async function judge(t, { file, fixtures, what }) {
  const byPlace = new Map();
  const seen = [];
  for (const size of SIZES) {
    for (const fx of fixtures) {
      const r = await fit(t, size, fx);
      if (r.clipped.length === 0) seen.push(fx.label + " whole at " + size.name);
      for (const c of r.clipped) {
        const key = fx.label + " " + c.place;
        byPlace.set(key, (byPlace.get(key) ?? []).concat(size.width + ":+" + c.px));
      }
    }
  }
  const fails = [...byPlace].map(([key, at]) => key + " " + at.join(" "));
  return { fails, seen, what };
}
