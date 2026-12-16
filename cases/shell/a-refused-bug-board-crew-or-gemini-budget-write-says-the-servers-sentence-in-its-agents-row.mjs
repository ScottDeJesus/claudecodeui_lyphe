// With Settings → Agents' Sort confidence, Who picks the crew and Gemini budget per plan rows loaded and each PUT refused with {error},
// changing the row's value shows that server's sentence in the Agents tab, not a silent snap-back to the old value (card: API keys /
// GitHub credentials settings … — its three sibling hooks, named "same shape, unconfirmed"). At 1440x900 and 390x844. Each route is
// answered in the page; nothing reaches the dispatcher or the server and nothing is written.
//
// protects: src/modules/settings/hooks/useBugBoardSettings.ts, src/modules/settings/hooks/useCrewSwitch.ts, src/modules/settings/hooks/useGeminiPlanCap.ts, src/modules/settings/tabs/agents-settings/sections/content/RunnerBugBoardRow.tsx, src/modules/settings/tabs/agents-settings/sections/content/RunnerCrewRow.tsx, src/modules/settings/tabs/agents-settings/sections/content/RunnerGeminiBudgetRow.tsx
// writes: none

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { openAgents, until, THRESHOLD_FIELD } from "../lib/agents_settings.mjs";

const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const CONFIG = /\/api\/kanban-dispatch\/settings(\?|$)/;
const CREW = /\/api\/settings\/pipeline-crew(\?|$)/;
const CAP = /\/api\/settings\/gemini-plan-cap(\?|$)/;
const WINDOW = ".modal-backdrop";
// The runner keeps 400 characters of a verdict line: it opens with every failing file, then the details.
const lead = (faults) => "fails in " + ["useBugBoardSettings.ts", "useCrewSwitch.ts", "useGeminiPlanCap.ts"].filter((n) => faults.some((x) => x.includes(n))).join(", ") + " — ";
const flat = (s) => String(s ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
const windowText = async (page) => flat(await page.locator(WINDOW).first().innerText().catch(() => ""));
const json = (status, body) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

runCase(async (t) => {
  const faults = [];
  for (const viewport of SIZES) {
    const at = viewport.width + "x" + viewport.height;
    const page = await withPage(t, { viewport });
    const writes = [];
    const answer = (name, getBody, sentence) => (route) => {
      const method = route.request().method();
      if (method === "GET") return route.fulfill(json(200, getBody));
      writes.push(name);
      return route.fulfill(json(500, { success: false, error: sentence }));
    };
    await page.context().route(CONFIG, answer("config", { threshold: 0.91, ageDays: 3 }, "case: sort refused"));
    await page.context().route(CREW, answer("crew", { by: "odysseus", picks: { recorded: 5, same: 3 } }, "case: crew refused"));
    await page.context().route(CAP, answer("cap", { usd: 5 }, "case: cap refused"));
    await openAgents(page);

    const check = async (place, label, sentence, press) => {
      await press();
      if (!(await until(async () => (await windowText(page)).includes(sentence), 6000))) {
        faults.push(place + " at " + at + ": " + label + " refused shows no \"" + sentence + "\" in the Agents tab (it snaps back silently)");
      }
    };

    const field = page.locator(THRESHOLD_FIELD).first();
    await field.scrollIntoViewIfNeeded();
    await check("useBugBoardSettings.ts", "a new Sort confidence", "case: sort refused", async () => { await field.fill("0.8"); await field.press("Enter"); });

    const crew = page.locator("[data-runner-crew]").first();
    await crew.scrollIntoViewIfNeeded();
    await check("useCrewSwitch.ts", "choosing The pipeline file picks", "case: crew refused", async () => {
      await crew.locator("button, [role=combobox]").first().click();
      await page.getByRole("option", { name: "The pipeline file picks" }).first().click();
    });

    const cap = page.locator("[data-runner-gemini-budget] input").first();
    await cap.scrollIntoViewIfNeeded();
    await check("useGeminiPlanCap.ts", "a new Gemini budget", "case: cap refused", async () => { await cap.fill("7"); await cap.press("Enter"); });

    for (const need of ["config", "crew", "cap"]) if (!writes.includes(need)) faults.push("the case's presses sent no " + need + " write at " + at + " — it judged nothing for it");
  }
  if (faults.length) return broken(lead(faults) + faults.join(" | "));
  return held("a refused Sort confidence, crew choice and Gemini budget each show the server's sentence in the Agents tab, at 1440x900 and 390x844");
});
