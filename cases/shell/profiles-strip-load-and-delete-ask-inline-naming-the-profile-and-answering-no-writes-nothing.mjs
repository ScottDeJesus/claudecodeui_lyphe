// protects: src/modules/agent-launch/AgentLaunchProfiles.tsx, src/modules/i18n/locales/en/common.json
// writes: none
//
// LOAD AND DELETE ASK ONE LINE INSIDE THE STRIP. Load of a non-current profile names it and says the whole launch table is
// replaced, the R&D and Arete rows too; Delete names it; neither opens a browser dialog, a second dialog or a tooltip; "no" sends
// no write; a yes sends at most the one call for that verb (the fill wires it). Load on the current profile asks nothing.

import { broken, held, runCase } from "../lib/case.mjs";
import { choose, openStrip, press } from "../lib/profiles_strip.mjs";

const SAVED = [
  { name: "Day shift", saved_at: "2026-12-14T08:00:00Z", current: false },
  { name: "Night shift", saved_at: "2026-12-15T22:41:07Z", current: true },
];

runCase(async (t) => {
  const { page, requests, strip } = await openStrip(t, { profiles: SAVED });
  let nativeDialogs = 0;
  page.on("dialog", (d) => { nativeDialogs += 1; d.dismiss().catch(() => undefined); });
  const windows = await page.locator('[role="dialog"]').count();
  await choose(page, "Day shift");

  await press(strip, "Load").click();
  const load = strip.locator('[data-agent-profile-question="load"]');
  if (!(await load.waitFor({ timeout: 5000 }).then(() => true, () => false))) return broken("Load on a non-current profile asked no question in the strip");
  const said = ((await load.textContent()) ?? "").replace(/\s+/g, " ");
  if (!said.includes("Day shift")) return broken(`the load question does not name the profile: "${said}"`);
  if (!/whole launch table/i.test(said) || !said.includes("R&D") || !said.includes("Arete")) return broken(`the load question does not say the whole launch table is replaced, the R&D and Arete rows too: "${said}"`);
  if ((await page.locator('[role="dialog"]').count()) !== windows || nativeDialogs > 0 || (await page.locator('[role="tooltip"]').count()) > 0) return broken("the load question opened a dialog, a window or a tooltip");
  if (requests.length !== 0) return broken(`asking to load sent a write before any yes: ${JSON.stringify(requests)}`);
  await strip.getByRole("button", { name: /^Don.t load$/ }).click();
  await page.waitForTimeout(600);
  if (requests.length !== 0 || (await strip.locator("[data-agent-profile-question]").count()) !== 0) return broken("answering no to the load question sent a write or left it standing");

  await press(strip, "Delete").click();
  const del = strip.locator('[data-agent-profile-question="delete"]');
  if (!(await del.waitFor({ timeout: 5000 }).then(() => true, () => false))) return broken("Delete asked no question in the strip");
  const dsaid = ((await del.textContent()) ?? "").replace(/\s+/g, " ");
  if (!dsaid.includes("Day shift")) return broken(`the delete question does not name the profile: "${dsaid}"`);
  if ((await page.locator('[role="dialog"]').count()) !== windows || nativeDialogs > 0) return broken("the delete question opened a dialog or a window");
  await strip.getByRole("button", { name: /^Don.t delete$/ }).click();
  await page.waitForTimeout(600);
  if (requests.length !== 0) return broken(`answering no to the delete question sent a write: ${JSON.stringify(requests)}`);

  await press(strip, "Load").click();
  await strip.getByRole("button", { name: "Load it", exact: true }).click();
  await page.waitForTimeout(800);
  if ((await strip.locator("[data-agent-profile-question]").count()) !== 0) return broken("the yes left the load question standing");
  const bad = requests.filter((r) => !(r.method === "POST" && r.path === "/api/agent-launch/profiles/load" && r.body && r.body.name === "Day shift"));
  if (bad.length > 0 || requests.length > 1) return broken(`the load yes sent ${JSON.stringify(requests)}, not at most one POST /api/agent-launch/profiles/load {"name":"Day shift"}`);

  await choose(page, "Night shift");
  await press(strip, "Load").click({ force: true }); // aria-disabled, never disabled: the press is allowed and must ask nothing
  if ((await strip.locator("[data-agent-profile-question]").count()) !== 0) return broken("Load on the current profile asked a question");
  return held("Load and Delete ask one inline line naming the profile (Load adds the whole-table, R&D and Arete sentence), open no dialog or tooltip, a no sends nothing, a yes sends at most its one call, and Load on the current profile asks nothing");
});
