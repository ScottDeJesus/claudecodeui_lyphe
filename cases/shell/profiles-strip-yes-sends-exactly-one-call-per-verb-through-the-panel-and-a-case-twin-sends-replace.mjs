// protects: src/modules/agent-launch/AgentLaunchPanel.tsx, src/modules/agent-launch/hooks/useAgentLaunch.ts, src/shared/api.ts, src/modules/agent-launch/AgentLaunchProfiles.tsx
// writes: none
//
// Edit Agent Chains over a census that lists profiles → a name typed in Save as and entered, a Load and a Delete each answered yes, and a case-twin name answered Replace it → the window sends exactly four calls in order: PUT /api/agent-launch/profiles {name, replace:false}, POST …/profiles/load {name}, POST …/profiles/delete {name}, PUT …/profiles {name as typed, replace:true}, and no verb sends two.

import { broken, held, runCase } from "../lib/case.mjs";
import { openWire, PUT_PATH } from "../lib/profiles_wire.mjs";
import { choose, press, SAVED } from "../lib/profiles_strip.mjs";

const settle = (page) => page.waitForTimeout(700);

runCase(async (t) => {
  const { page, wire, strip } = await openWire(t, { profiles: SAVED }, (_call, census) => ({ status: 200, body: census }));
  const same = (i, method, path, body) => wire[i] && wire[i].method === method && wire[i].path === path && JSON.stringify(wire[i].body) === JSON.stringify(body);

  await press(strip, "Save as…").click();
  await strip.locator("#agent-profile-name").fill("Fresh start");
  await page.keyboard.press("Enter");
  await settle(page);
  if (!same(0, "PUT", PUT_PATH, { name: "Fresh start", replace: false }) || wire.length !== 1) return broken("a typed name entered did not send exactly PUT " + PUT_PATH + " {name, replace:false}: " + JSON.stringify(wire));

  await choose(page, "Day shift");
  await press(strip, "Load").click();
  await strip.getByRole("button", { name: "Load it", exact: true }).click();
  await settle(page);
  if (!same(1, "POST", PUT_PATH + "/load", { name: "Day shift" }) || wire.length !== 2) return broken("Load it did not send exactly one POST …/profiles/load {name}: " + JSON.stringify(wire.slice(1)));

  await press(strip, "Delete").click();
  await strip.getByRole("button", { name: "Delete it", exact: true }).click();
  await settle(page);
  if (!same(2, "POST", PUT_PATH + "/delete", { name: "Day shift" }) || wire.length !== 3) return broken("Delete it did not send exactly one POST …/profiles/delete {name}: " + JSON.stringify(wire.slice(2)));

  await press(strip, "Save as…").click();
  await strip.locator("#agent-profile-name").fill("night shift");
  await page.keyboard.press("Enter");
  await strip.getByRole("button", { name: "Replace it", exact: true }).click();
  await settle(page);
  if (!same(3, "PUT", PUT_PATH, { name: "night shift", replace: true }) || wire.length !== 4) return broken("Replace it did not send exactly PUT {name as typed, replace:true}: " + JSON.stringify(wire.slice(3)));
  return held("a typed name, a Load, a Delete and a Replace each sent exactly one call to the profile routes with the name (and replace flag) as typed, in order");
});
