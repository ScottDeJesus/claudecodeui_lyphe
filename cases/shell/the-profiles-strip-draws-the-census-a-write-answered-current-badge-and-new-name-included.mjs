// protects: src/modules/agent-launch/AgentLaunchPanel.tsx, src/modules/agent-launch/hooks/useAgentLaunch.ts, src/shared/api.ts, src/modules/agent-launch/AgentLaunchProfiles.tsx
// writes: none
//
// A write's answer carrying a census with a different current mark and an added profile → the strip draws that answer — the current badge follows the loaded profile, the Load press is no longer live on it, and the saved name is listed in the chooser — with no copy of the marks kept by the panel.

import { broken, held, runCase } from "../lib/case.mjs";
import { openWire } from "../lib/profiles_wire.mjs";
import { choose, press } from "../lib/profiles_strip.mjs";

const BEFORE = [
  { name: "Day shift", saved_at: "2026-12-14T08:00:00Z", current: false },
  { name: "Night shift", saved_at: "2026-12-15T22:41:07Z", current: true },
];
const AFTER = [
  { name: "Day shift", saved_at: "2026-12-14T08:00:00Z", current: true },
  { name: "Fresh start", saved_at: "2026-12-16T00:10:00Z", current: true },
  { name: "Night shift", saved_at: "2026-12-15T22:41:07Z", current: false },
];

runCase(async (t) => {
  let next = null;
  const { page, strip } = await openWire(t, { profiles: BEFORE }, (_call, census) => ({ status: 200, body: { ...census, profiles: next ?? census.profiles } }));
  const chosenCurrent = () => strip.locator("[data-agent-profile-chosen] [data-agent-profile-current]").count();
  if ((await chosenCurrent()) !== 1) return broken("the strip did not open on the current profile with its badge");
  await choose(page, "Day shift");
  if ((await chosenCurrent()) !== 0) return broken("Day shift wears the current badge before the load");
  next = AFTER;
  await press(strip, "Load").click();
  await strip.getByRole("button", { name: "Load it", exact: true }).click();
  await page.waitForTimeout(1000);
  if ((await chosenCurrent()) !== 1) return broken("after the load's answer made Day shift current the strip shows no badge on it");
  if ((await press(strip, "Load").getAttribute("aria-disabled")) !== "true") return broken("Load stayed live on a profile the answer says is current");
  await page.locator('.vv-select__trigger[aria-label="Saved profiles"]').first().click();
  const names = await page.getByRole("listbox", { name: "Saved profiles" }).getByRole("option").allInnerTexts();
  if (!names.some((n) => /Fresh start/.test(n))) return broken("the name the answer added is not listed in the chooser: " + JSON.stringify(names));
  return held("the strip draws the answered census: the loaded profile wears current, its Load is no longer live, and the added name is listed");
});
