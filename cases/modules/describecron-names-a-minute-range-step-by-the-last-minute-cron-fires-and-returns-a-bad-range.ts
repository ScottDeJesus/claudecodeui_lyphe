// protects: server/modules/schedules/schedules-cron-describe.ts
// writes: none
//
// describeCron's "a-b/N" minute rule fires only for a <= b <= 59, names the last minute cron actually
// hits (a + floor((b-a)/N)*N) as the end, says "every hour at :aa" when one step leaves the range,
// and hands a reversed or out-of-range range back untouched.

import { broken, held, runCase } from "../lib/case.mjs";

const PLACE = "server/modules/schedules/schedules-cron-describe.ts";
const DOC = new URL("../../" + PLACE, import.meta.url);

const EXPECTED: Array<[string, string]> = [
  ["5-59/45 * * * *", "every 45 minutes from :05 to :50"],
  ["0-30/10 * * * *", "every 10 minutes from :00 to :30"],
  ["10-20/30 * * * *", "every hour at :10"],
  ["50-10/5 * * * *", "50-10/5 * * * *"],
  ["5-70/5 * * * *", "5-70/5 * * * *"],
];

runCase(async () => {
  const { describeCron } = await import(DOC.href);
  const wrong: string[] = [];
  for (const [expression, want] of EXPECTED) {
    const got = describeCron(expression);
    if (got !== want) wrong.push(JSON.stringify(expression) + " -> " + JSON.stringify(got) + " (want " + JSON.stringify(want) + ")");
  }
  if (wrong.length > 0) return broken(PLACE + ": " + wrong.join("; "));
  return held("a-b/N: ends named at the last minute hit, a single-hit range said as every hour at :aa, 50-10/5 and 5-70/5 handed back untouched");
});