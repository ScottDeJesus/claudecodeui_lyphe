// The crew row (modular-pipelines--settings-row phase 3), Settings -> Agents on the dev client. Every request to
// /api/settings/pipeline-crew is answered here and none leaves the page: the live switch is the operator's and this case never sets
// it. Read { by: odysseus, picks: 3 of 5 }: the row reads odysseus with the line "agreed with Odysseus on 3 of 5 phases". Choosing
// "The pipeline file picks" sends one PUT whose body is exactly { by: "script" }, and the row draws the answer. Reloaded on picks
// 0 of 0 the line is "No phase has been recorded yet."; on picks null no line is drawn.
//
// protects: src/modules/settings/tabs/agents-settings/sections/content/RunnerCrewRow.tsx, src/modules/settings/hooks/useCrewSwitch.ts, src/shared/api.ts, src/modules/settings/tabs/agents-settings/sections/content/RunnerModelContent.tsx
// writes: none

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { openAgents, until } from "../lib/agents_settings.mjs";

const CREW = /\/api\/settings\/pipeline-crew(\?|$)/;
const ROW = "[data-runner-crew]";
const PICKS = "[data-runner-crew-picks]";
const flat = (s) => String(s ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

runCase(async (t) => {
  const page = await withPage(t);
  let state = { by: "odysseus", picks: { recorded: 5, same: 3 } };
  const puts = [];
  await page.context().route(CREW, (route) => {
    const request = route.request();
    if (request.method() === "PUT") {
      let body;
      try { body = request.postDataJSON(); } catch { body = request.postData(); }
      puts.push(body);
      if (body && (body.by === "odysseus" || body.by === "script")) state = { ...state, by: body.by };
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(state) });
  });

  await openAgents(page);
  const row = page.locator(ROW).first();
  await row.scrollIntoViewIfNeeded();
  if (!(await until(async () => (await row.getAttribute("data-runner-crew")) === "odysseus", 15000))) return broken("the crew row never read odysseus; it reads " + (await row.getAttribute("data-runner-crew")));
  const line = flat(await row.locator(PICKS).first().textContent({ timeout: 5000 }).catch(() => null));
  if (!line.includes("agreed with Odysseus on 3 of 5 phases")) return broken("with picks 3 of 5 the line under the row reads " + JSON.stringify(line));

  await row.locator("button, [role=combobox]").first().click();
  await page.getByRole("option", { name: "The pipeline file picks" }).first().click();
  if (!(await until(() => puts.length > 0, 10000))) return broken("choosing The pipeline file picks sent no PUT");
  await page.waitForTimeout(800);
  if (puts.length !== 1 || JSON.stringify(puts[0]) !== JSON.stringify({ by: "script" })) return broken("the choice sent " + JSON.stringify(puts) + ", not one PUT { by: script }");
  if (!(await until(async () => (await row.getAttribute("data-runner-crew")) === "script", 8000))) return broken("after the PUT answered script the row reads " + (await row.getAttribute("data-runner-crew")));

  state = { by: "script", picks: { recorded: 0, same: 0 } };
  await page.reload();
  await openAgents(page);
  const none = flat(await page.locator(ROW + " " + PICKS).first().textContent({ timeout: 15000 }).catch(() => null));
  if (none !== "No phase has been recorded yet.") return broken("with picks 0 of 0 the line reads " + JSON.stringify(none));

  state = { by: "script", picks: null };
  await page.reload();
  await openAgents(page);
  if (!(await until(async () => (await page.locator(ROW).first().getAttribute("data-runner-crew").catch(() => null)) === "script", 15000))) return broken("on picks null the row never read script");
  const drawn = await page.locator(ROW + " " + PICKS).count();
  if (drawn !== 0) return broken("with picks null the row still draws a picks line: " + JSON.stringify(flat(await page.locator(ROW + " " + PICKS).first().textContent())));
  return held("row read odysseus with 3 of 5; the choice sent one PUT { by: script } (answered here, never sent) and the row read script; 0 of 0 -> " + JSON.stringify(none) + "; picks null -> no line");
});
