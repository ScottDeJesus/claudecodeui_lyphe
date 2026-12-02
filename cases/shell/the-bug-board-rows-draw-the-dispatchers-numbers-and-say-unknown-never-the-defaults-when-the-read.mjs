// protects: src/modules/settings/hooks/useBugBoardSettings.ts, src/modules/settings/tabs/agents-settings/sections/content/RunnerBugBoardRow.tsx
// writes: none
//
// Settings → Agents draws the dispatcher's two card numbers as `GET /api/kanban-dispatch/settings` answers them, and
// says it does not know them when that read fails or answers a confidence outside its bounds: never the shipped 0.80,
// a number a reader would believe. Try again reads once more.
//
// The read is answered by the page (lib/agents_settings.mjs): first a 502, then a threshold of 1.5 (outside 0.50-0.99),
// then threshold 0.91 and ageDays 3, the press of the Sort confidence row's Try again moving it on. Nothing reaches the
// dispatcher.

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { AGE_DAYS_ROW, answerCardConfig, openAgents, THRESHOLD_FIELD, THRESHOLD_ROW, until } from "../lib/agents_settings.mjs";

const ANSWERS = [
  { status: 502, body: { error: "dispatcher card config did not answer: the case said so" } },
  { status: 200, body: { threshold: 1.5, ageDays: 3 } },
  { status: 200, body: { threshold: 0.91, ageDays: 3 } },
];

runCase(async (t) => {
  const page = await withPage(t);
  let step = 0;
  const { requests } = await answerCardConfig(page, { get: () => ANSWERS[step] });
  const gets = () => requests.filter((r) => r.method === "GET").length;
  await openAgents(page);

  const attrs = () => page.evaluate(([th, age]) => [
    document.querySelector(th)?.getAttribute("data-runner-bug-board-threshold"),
    document.querySelector(age)?.getAttribute("data-runner-bug-board-age-days"),
  ], [THRESHOLD_ROW, AGE_DAYS_ROW]);
  // While the confidence is unknown its control slot holds the retry, the row's one button.
  const retry = page.locator(`${THRESHOLD_ROW} button`).first();
  const words = async () => ((await page.locator(THRESHOLD_ROW).first().textContent()) ?? "").replace(/\s+/g, " ");
  const said = [];

  for (const [at, what] of [[0, "a 502"], [1, "a threshold of 1.5"]]) {
    step = at;
    const before = gets();
    if (at > 0) await retry.click({ timeout: 10000 });
    const asked = await until(async () => gets() > before || (at === 0 && gets() > 0));
    if (!asked) return broken(`${at === 0 ? "opening Settings → Agents" : "pressing Try again"} sent no GET /api/kanban-dispatch/settings`);
    await page.waitForTimeout(1200); // the answer is in hand: what the rows draw now is what they made of it
    const unknown = await until(async () => {
      const [th, age] = await attrs();
      return th === "unknown" && age === "unknown" && /could not be read/i.test(await words()) ? true : null;
    });
    if (!unknown) {
      const [th, age] = await attrs();
      return broken(`after ${what} the rows read threshold ${th} and age days ${age}, not unknown; the confidence row says "${(await words()).slice(0, 160)}"`);
    }
    if ((await retry.count()) === 0) return broken(`after ${what} the Sort confidence row offers no Try again`);
    said.push(`${what}: unknown, with Try again`);
  }

  step = 2;
  await retry.click({ timeout: 10000 });
  const good = await until(async () => {
    const [th, age] = await attrs();
    return th === "0.91" && age === "3" ? true : null;
  });
  const [th, age] = await attrs();
  if (!good) return broken(`after threshold 0.91 and ageDays 3 were answered and Try again pressed, the rows read threshold ${th} and age days ${age}`);
  const field = await page.locator(THRESHOLD_FIELD).inputValue();
  if (field !== "0.91") return broken(`the confidence field reads "${field}", not 0.91`);
  return held(`${said.join("; ")}; then 0.91 and 3 days drawn after Try again`);
});
