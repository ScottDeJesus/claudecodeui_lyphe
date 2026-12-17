// protects: src/modules/agent-launch/AgentLaunchProfiles.tsx, src/modules/agent-launch/AgentLaunchPanel.tsx, src/modules/i18n/locales/en/common.json
// writes: none
//
// THE PROFILES STRIP IS DRAWN ONLY WHEN THE CENSUS CARRIES `profiles`, AND SAYS WHICH STATE IT IS IN. A census with no
// `profiles` key (a CLI older than profiles) draws no strip; `profiles: []` says none is saved and offers only Save as;
// saved names with none current say these settings match no saved profile; one current is the chosen one and wears the
// "current" badge, with Load not live. The census is the running server's, reshaped by the page; nothing is written.

import { broken, held, runCase } from "../lib/case.mjs";
import { choose, openStrip, press, SAVED, STRIP } from "../lib/profiles_strip.mjs";

const text = async (loc) => ((await loc.textContent().catch(() => "")) ?? "").replace(/\s+/g, " ").trim();

runCase(async (t) => {
  const { page, requests, strip, reopen } = await openStrip(t, { absent: true });
  if ((await page.locator(STRIP).count()) !== 0) return broken("a census with no profiles key still draws the Profiles strip");

  await reopen({ profiles: [] });
  await strip.waitFor({ timeout: 10000 }).catch(() => undefined);
  if ((await page.locator(STRIP).count()) === 0) return broken("a census with profiles [] draws no Profiles strip");
  const empty = await text(strip.locator("[data-agent-profiles-status]"));
  if (!/no profile saved/i.test(empty)) return broken(`with no profile saved the strip says "${empty}", not that none is saved`);
  if ((await press(strip, "Save as…").count()) !== 1) return broken("with no profile saved the strip does not offer Save as");
  const extra = (await strip.getByRole("button").allTextContents()).map((s) => s.trim()).filter((s) => s !== "Save as…");
  if (extra.length > 0 || (await strip.locator(".vv-select__trigger").count()) > 0) return broken(`with no profile saved the strip offers more than Save as: ${JSON.stringify(extra)}`);

  await reopen({ profiles: SAVED });
  const none = await text(strip.locator("[data-agent-profiles-status]"));
  if (!/match no saved profile/i.test(none)) return broken(`with three saved and none current the strip says "${none}", not that the settings match no saved profile`);
  if ((await strip.locator("[data-agent-profile-current]").count()) !== 0) return broken("a current badge is drawn while no profile is current");

  await reopen({ profiles: SAVED.map((p) => (p.name === "Night shift" ? { ...p, current: true } : p)) });
  const shown = await text(strip.locator(".vv-select__trigger").first());
  if (!shown.includes("Night shift")) return broken(`on open the chooser shows "${shown}", not the current profile Night shift`);
  const badge = await text(strip.locator("[data-agent-profile-current]"));
  if (!/current/i.test(badge)) return broken(`the chosen current profile wears no current badge (reads "${badge}")`);
  if ((await press(strip, "Load").getAttribute("aria-disabled")) !== "true") return broken("Load is live for a profile that is already current");
  await press(strip, "Load").click({ force: true }); // aria-disabled, never disabled: the press is allowed and must ask nothing
  if ((await strip.locator("[data-agent-profile-question]").count()) !== 0) return broken("pressing Load on the current profile asked a question");
  await choose(page, "Day shift");
  if ((await strip.locator("[data-agent-profile-current]").count()) !== 0) return broken("a non-current profile wears the current badge");
  if ((await press(strip, "Load").getAttribute("aria-disabled")) === "true") return broken("Load is not live for a profile that is not current");
  if (requests.length > 0) return broken(`drawing the states sent a write: ${JSON.stringify(requests)}`);
  return held("no profiles key → no strip; [] → the none-saved sentence and Save as alone; none current → the match-none sentence; the current one is chosen on open with its badge and a Load that is not live");
});
