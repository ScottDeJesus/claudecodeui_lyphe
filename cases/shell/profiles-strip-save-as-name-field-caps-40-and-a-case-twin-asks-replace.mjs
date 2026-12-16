// protects: src/modules/agent-launch/AgentLaunchProfiles.tsx, src/modules/i18n/locales/en/common.json
// writes: none
//
// SAVE AS OPENS A ONE-LINE NAME FIELD INSIDE THE STRIP, AND A NAME THAT MATCHES A LISTED ONE WITHOUT REGARD TO CASE ASKS BEFORE IT
// REPLACES. The field stops at 40 characters, has Save and Cancel, Cancel closes it; Enter on "NIGHT SHIFT" asks one line about
// replacing "Night shift" and sends nothing; its no sends nothing; a name no profile has never asks and never sends replace: true.

import { broken, held, runCase } from "../lib/case.mjs";
import { openStrip, press, SAVED } from "../lib/profiles_strip.mjs";

runCase(async (t) => {
  const { page, requests, strip } = await openStrip(t, { profiles: SAVED });
  await press(strip, "Save as…").click();
  const field = strip.locator("#agent-profile-name");
  if ((await field.count()) !== 1) return broken("Save as opened no name field inside the strip");
  if ((await field.getAttribute("maxlength")) !== "40") return broken(`the name field's maxLength is ${await field.getAttribute("maxlength")}, not 40`);
  await field.click();
  await field.pressSequentially("a".repeat(50));
  const len = (await field.inputValue()).length;
  if (len !== 40) return broken(`typing 50 characters left ${len} in the name field, not 40`);
  if ((await press(strip, "Save").count()) !== 1 || (await press(strip, "Cancel").count()) !== 1) return broken("the name field lacks Save or Cancel");
  await press(strip, "Cancel").click();
  if ((await strip.locator("#agent-profile-name").count()) !== 0) return broken("Cancel left the name field open");

  await press(strip, "Save as…").click();
  await strip.locator("#agent-profile-name").pressSequentially("NIGHT SHIFT");
  await page.keyboard.press("Enter");
  const q = strip.locator('[data-agent-profile-question="replace"]');
  if (!(await q.waitFor({ timeout: 5000 }).then(() => true, () => false))) return broken("Enter on a name that matches Night shift without regard to case asked no replace question");
  const said = ((await q.textContent()) ?? "").replace(/\s+/g, " ");
  if (!said.includes("Night shift") || !/replace/i.test(said)) return broken(`the replace question reads "${said}", not one naming Night shift and replacing`);
  if (requests.length !== 0) return broken(`the replace question was asked after a write was already sent: ${JSON.stringify(requests)}`);
  await strip.getByRole("button", { name: /^Don.t replace$/ }).click();
  await page.waitForTimeout(600);
  if (requests.length !== 0) return broken(`answering no to the replace question sent a write: ${JSON.stringify(requests)}`);
  if ((await strip.locator("[data-agent-profile-question]").count()) !== 0) return broken("answering no left the question standing");
  if ((await strip.locator("#agent-profile-name").count()) !== 1) return broken("answering no closed the name field and lost what was typed");

  await strip.locator("#agent-profile-name").fill("Fresh start");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(800);
  if ((await strip.locator("[data-agent-profile-question]").count()) !== 0) return broken("a name no profile has asked a question");
  const replacing = requests.filter((r) => r.body && r.body.replace === true);
  if (replacing.length > 0) return broken(`a new name sent replace: true: ${JSON.stringify(replacing)}`);
  return held("the name field stops at 40 with Save and Cancel; a case twin asks one replace question and a no sends nothing and keeps the typing; a new name asks nothing and never sends replace: true");
});
