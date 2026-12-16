// protects: src/modules/agent-launch/AgentLaunchPanel.tsx, src/modules/agent-launch/hooks/useAgentLaunch.ts, src/shared/api.ts, src/modules/agent-launch/AgentLaunchProfiles.tsx, src/modules/i18n/locales/en/common.json
// writes: none
//
// A profile write the launch table refuses with 400 {error} → the panel's banner leads with 'Nothing changed — the launch table refused the profile change:' (never 'Not saved') over the CLI's sentence untouched, the strip's name field stays open holding what was typed, and the next accepted write clears the banner and closes the field.

import { broken, held, runCase } from "../lib/case.mjs";
import { openWire } from "../lib/profiles_wire.mjs";
import { choose, press, SAVED } from "../lib/profiles_strip.mjs";

const SENTENCE = "a profile named 'Fresh start' is kept already; say --replace to put new settings in its place";
const LEAD = "Nothing changed \u2014 the launch table refused the profile change:";

runCase(async (t) => {
  let refuse = true;
  const { page, wire, strip } = await openWire(t, { profiles: SAVED }, (_call, census) => (refuse ? { status: 400, body: { error: SENTENCE } } : { status: 200, body: census }));
  const banner = page.locator("[data-agent-refused]").first();
  const leadOf = async () => ((await banner.locator("p").first().textContent()) ?? "").trim();
  await choose(page, "Day shift");
  await press(strip, "Delete").click();
  await strip.getByRole("button", { name: "Delete it", exact: true }).click();
  if (!(await banner.waitFor({ timeout: 8000 }).then(() => true, () => false))) return broken("a refused profile delete drew no banner");
  if ((await leadOf()) !== LEAD) return broken("a refused delete leads with " + JSON.stringify(await leadOf()) + ", not the profiles lead (a delete is never 'not saved')");
  if (((await banner.locator("p").nth(1).textContent()) ?? "").trim() !== SENTENCE) return broken("the banner does not carry the CLI's sentence untouched");

  await press(strip, "Save as…").click();
  await strip.locator("#agent-profile-name").fill("Fresh start");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(800);
  if ((await leadOf()) !== LEAD) return broken("a refused save leads with " + JSON.stringify(await leadOf()) + ", not the profiles lead");
  const field = strip.locator("#agent-profile-name");
  if ((await field.count()) !== 1 || (await field.inputValue()) !== "Fresh start") return broken("a refusal closed the name field or lost what was typed");

  refuse = false;
  await press(strip, "Save").click();
  await page.waitForTimeout(1000);
  if ((await page.locator("[data-agent-refused]").count()) !== 0) return broken("an accepted write left the refusal banner standing");
  if ((await strip.locator("#agent-profile-name").count()) !== 0) return broken("an accepted save left the name field open");
  if (wire.length < 3) return broken("fewer than three calls reached the wire: " + JSON.stringify(wire));
  return held("a refused save and a refused delete both lead Nothing changed over the CLI's sentence, the typed name survives the refusal, and the next accepted write clears the banner and closes the field");
});
