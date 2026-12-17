// protects: src/modules/agent-launch/AgentLaunchPanel.tsx, src/modules/agent-launch/hooks/useAgentLaunch.ts, src/shared/api.ts, src/modules/agent-launch/AgentLaunchProfiles.tsx
// writes: none
//
// Edit Agent Chains with a profile write in flight → the Profiles strip alone is held (aria-busy, pointer events off, no button disabled), a press forced through sends no second call, no row or Defaults block is held, and when the answer lands the hold lifts.

import { broken, held, runCase } from "../lib/case.mjs";
import { openWire } from "../lib/profiles_wire.mjs";
import { choose, press, SAVED } from "../lib/profiles_strip.mjs";

runCase(async (t) => {
  const { page, wire, strip } = await openWire(t, { profiles: SAVED }, (_call, census) => ({ status: 200, body: census, delay: 2500 }));
  if ((await strip.getAttribute("aria-busy")) !== null) return broken("the strip is aria-busy before any write");
  await choose(page, "Day shift");
  await press(strip, "Delete").click();
  await strip.getByRole("button", { name: "Delete it", exact: true }).click();
  await page.waitForTimeout(500);
  if (wire.length !== 1) return broken("the yes did not send its one call: " + JSON.stringify(wire));
  const read = await page.evaluate((sel) => {
    const s = document.querySelector(sel);
    const inner = s.firstElementChild;
    const panel = document.querySelector("[data-agent-launch-panel]");
    const others = [...panel.querySelectorAll('[data-agent-row][aria-busy="true"], [data-agent-defaults][aria-busy="true"]')].length;
    return { busy: s.getAttribute("aria-busy"), pointer: getComputedStyle(inner).pointerEvents, disabled: s.querySelectorAll("button:disabled, input:disabled").length, others };
  }, "[data-agent-profiles]");
  if (read.busy !== "true") return broken("the strip is not aria-busy while its write is out: " + JSON.stringify(read));
  if (read.pointer !== "none") return broken("the held strip's pointer events are " + read.pointer + ", not none");
  if (read.disabled !== 0) return broken(read.disabled + " controls of the held strip are disabled; a held strip is never disabled");
  if (read.others !== 0) return broken(read.others + " row or the Defaults block is aria-busy while a profile write is out");
  await page.evaluate(() => { for (const b of document.querySelectorAll("[data-agent-profiles] button")) b.click(); });
  await page.waitForTimeout(400);
  if (wire.length !== 1) return broken("presses forced through the held strip sent more calls: " + JSON.stringify(wire));
  await page.waitForFunction(() => document.querySelector("[data-agent-profiles]")?.getAttribute("aria-busy") === null, null, { timeout: 8000 }).catch(() => undefined);
  if ((await strip.getAttribute("aria-busy")) !== null) return broken("the strip stayed held after its write was answered");
  return held("while one profile write is out the strip alone is aria-busy with pointer events off and nothing disabled, forced presses send nothing more, and the hold lifts on the answer");
});
