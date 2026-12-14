// protects: server/modules/schedules/schedules-cron-describe.ts
// writes: none
//
// describeCron's "*/N" minute rule says "every N minutes" only when cron runs it evenly (N divides 60,
// N < 60), says "every hour at :00" for N >= 60, and hands any other step back untouched.

import { broken, held, runCase } from "../lib/case.mjs";

const PLACE = "server/modules/schedules/schedules-cron-describe.ts";
const DOC = new URL("../../" + PLACE, import.meta.url);

const EXPECTED: Array<[string, string]> = [
  ["*/7 * * * *", "*/7 * * * *"],
  ["*/90 * * * *", "every hour at :00"],
  ["*/60 * * * *", "every hour at :00"],
  ["*/15 * * * *", "every 15 minutes"],
  ["*/1 * * * *", "every minute"],
  ["*/0 * * * *", "*/0 * * * *"],
];

runCase(async () => {
  const { describeCron } = await import(DOC.href);
  const wrong: string[] = [];
  for (const [expression, want] of EXPECTED) {
    const got = describeCron(expression);
    if (got !== want) wrong.push(JSON.stringify(expression) + " -> " + JSON.stringify(got) + " (want " + JSON.stringify(want) + ")");
  }
  if (wrong.length > 0) return broken(PLACE + ": " + wrong.join("; "));
  return held("*/N: */15 and */1 said, */60 and */90 every hour at :00, */7 and */0 handed back untouched");
});