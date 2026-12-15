// protects: src/modules/chat/tools/CollapsibleDisplay.tsx, src/modules/chat/tools/PlanDisplay.tsx, src/shared/ui/Collapsible.tsx
// writes: none
//
// Card "The raw-params caret never turns" (b-153 c-2607): the 'raw params' fold under a tool call (CollapsibleDisplay)
// and under a plan (PlanDisplay) drew its caret with data-[state=open]:rotate-90 on the svg, a variant that matches only
// an element that itself carries data-state; the shared Collapsible puts data-state on the trigger button, never on its
// svg, so the caret pointed right open or closed. This case holds the cure: on a signed-in page of the dev client at
// 1440x900 and 390x844, each component is rendered from the served source with show-raw-parameters on, the fold's
// trigger (the button reading "raw params") is found, its caret svg sits at 0deg closed, the trigger is pressed, its
// aria-expanded reads true and the same svg turns to 90deg; the svg carries aria-hidden="true". A BROKEN line names each
// component and size that fails. Nothing is written; the rendered host is unmounted and removed.

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];
const PLACES = [
  { file: "src/modules/chat/tools/CollapsibleDisplay.tsx", url: "/src/modules/chat/tools/CollapsibleDisplay.tsx", name: "CollapsibleDisplay" },
  { file: "src/modules/chat/tools/PlanDisplay.tsx", url: "/src/modules/chat/tools/PlanDisplay.tsx", name: "PlanDisplay" },
];

runCase(async (t) => {
  const wrong = [];
  const said = [];
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    for (const place of PLACES) {
      const got = await page.evaluate(async ({ url, name }) => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const src = await (await fetch(url)).text();
        const ra = src.match(/["'](\/node_modules\/\.vite\/deps\/react\.js\?v=[^"']+)["']/);
        const mainSrc = await (await fetch("/src/main.tsx")).text();
        const da = mainSrc.match(/["'](\/node_modules\/\.vite\/deps\/react-dom_client\.js\?v=[^"']+)["']/);
        if (!ra || !da) return { cannot: "the page's React was not found (react in " + name + ": " + !!ra + ", react-dom/client in main.tsx: " + !!da + ")" };
        const R = await import(ra[1]);
        const React = R.default || R;
        const C = await import(da[1]);
        const createRoot = C.createRoot || (C.default && C.default.createRoot);
        let mod;
        try { mod = await import(url + "?case=" + Date.now()); } catch (e) { return { fail: name + " would not load: " + String((e && e.message) || e).slice(0, 160) }; }
        const View = mod[name];
        if (!View || !createRoot) return { fail: name + " or createRoot is not exported" };
        const host = document.createElement("div");
        host.style.cssText = "position:fixed;inset:0;z-index:2147483000;overflow:auto;background:#fff;padding:16px";
        document.body.appendChild(host);
        const root = createRoot(host);
        const props = name === "PlanDisplay"
          ? { title: "Plan", content: "step one", defaultOpen: true, showRawParameters: true, rawContent: '{"plan":"step one"}', toolName: "ExitPlanMode" }
          : { toolName: "Bash", title: "ls", defaultOpen: true, showRawParameters: true, rawContent: '{"command":"ls"}', toolCategory: "bash", children: React.createElement("div", null, "body") };
        const angle = (el) => {
          const cs = getComputedStyle(el);
          let deg = 0;
          if (cs.rotate && cs.rotate !== "none") { const m = cs.rotate.match(/(-?[\d.]+)deg/); if (m) deg += parseFloat(m[1]); }
          if (cs.transform && cs.transform !== "none") { const m = cs.transform.match(/matrix\(([^)]+)\)/); if (m) { const [a, b] = m[1].split(",").map(Number); deg += Math.atan2(b, a) * 180 / Math.PI; } }
          return Math.round(deg);
        };
        try {
          root.render(React.createElement(View, props));
          await sleep(500);
          const btn = [...host.querySelectorAll("button")].find((b) => /raw params/i.test(b.textContent || ""));
          if (!btn) return { fail: name + " drew no button reading 'raw params'" };
          const svg = btn.querySelector("svg");
          if (!svg) return { fail: name + "'s raw params trigger holds no caret svg" };
          const closed = angle(svg);
          const hiddenAttr = svg.getAttribute("aria-hidden");
          btn.click();
          await sleep(700);
          const expanded = btn.getAttribute("aria-expanded");
          const svg2 = btn.querySelector("svg") || svg;
          const open = angle(svg2);
          return { closed, open, expanded, hidden: hiddenAttr };
        } catch (e) {
          return { fail: name + " threw while rendering: " + String((e && e.message) || e).slice(0, 160) };
        } finally {
          try { root.unmount(); } catch {}
          host.remove();
        }
      }, { url: place.url, name: place.name });
      if (got.cannot) { wrong.push(`${size.name} ${place.file}: ${got.cannot}`); continue; }
      if (got.fail) { wrong.push(`${size.name} ${place.file}: ${got.fail}`); continue; }
      const bad = [];
      if (Math.abs(got.closed) > 2) bad.push(`caret closed at ${got.closed}deg, not 0`);
      if (got.expanded !== "true") bad.push(`trigger aria-expanded ${got.expanded} after the press`);
      if (Math.abs(got.open - 90) > 2) bad.push(`caret open at ${got.open}deg, not 90`);
      if (got.hidden !== "true") bad.push(`caret svg aria-hidden is ${got.hidden}`);
      if (bad.length) wrong.push(`${size.name} ${place.file}: ${bad.join(", ")}`);
      else said.push(`${size.name} ${place.name} 0->90`);
    }
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held(`raw params caret turns on open and is aria-hidden: ${said.join("; ")}`);
});