// protects: src/modules/agent-launch/AgentLaunchProfiles.tsx, src/modules/agent-launch/AgentLaunchPanel.tsx
// writes: none
//
// ON A 390-WIDE PHONE THE PROFILES CHOOSER TAKES THE STRIP'S FULL WIDTH AND LOAD, DELETE AND SAVE AS SIT BENEATH IT. Measured on the
// real window at 390×844 over a reshaped census; the panel scrolls no wider than the window.

import { broken, held, runCase } from "../lib/case.mjs";
import { openStrip, press, SAVED } from "../lib/profiles_strip.mjs";

runCase(async (t) => {
  const { page, strip } = await openStrip(t, { profiles: SAVED }, { width: 390, height: 844 });
  await strip.scrollIntoViewIfNeeded();
  const box = await strip.boundingBox();
  const sel = await strip.locator(".vv-select__trigger").first().boundingBox();
  if (!box || !sel) return broken("the strip or its chooser has no box at 390 wide");
  if (sel.width < box.width - 40) return broken(`the chooser is ${Math.round(sel.width)} px in a strip ${Math.round(box.width)} px wide: it does not take the full width`);
  for (const name of ["Load", "Delete", "Save as…"]) {
    const b = await press(strip, name).boundingBox();
    if (!b) return broken(`${name} has no box at 390 wide`);
    if (b.y < sel.y + sel.height - 1) return broken(`${name} sits at y=${Math.round(b.y)}, not beneath the chooser (bottom ${Math.round(sel.y + sel.height)})`);
    if (b.x < box.x - 1 || b.x + b.width > box.x + box.width + 1) return broken(`${name} runs outside the strip`);
  }
  const wide = await page.evaluate(() => {
    const over = [...document.querySelectorAll("[data-agent-launch-panel], [data-agent-launch-panel] *")].filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === "visible" && el.clientWidth > 0 && el.closest("[data-agent-profiles]"));
    return { page: document.documentElement.scrollWidth - innerWidth, inside: over.length };
  });
  if (wide.page > 1 || wide.inside > 0) return broken(`the strip overflows sideways at 390 wide: ${JSON.stringify(wide)}`);
  return held("at 390×844 the chooser spans the strip and Load, Delete and Save as sit beneath it inside it, with no sideways overflow");
});
