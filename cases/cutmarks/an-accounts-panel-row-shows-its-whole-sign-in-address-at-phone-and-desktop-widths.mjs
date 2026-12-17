// AN ACCOUNT ROW SHOWS ITS WHOLE SIGN-IN ADDRESS (card c-2799): AccountRowView drew the name as one truncate line beside the rings, so the tail that tells two accounts apart was cut and only a hover title held it.
//
// protects: src/modules/accounts/ClaudeAccountRowViews.tsx
// writes: none
//
// Every account row's name is read. The running app is walked at 1440x900 and 390x844 with GET /api/accounts answered with made-up accounts (lib/accounts_names.mjs): nothing is written.
// Judged by what the page measures: a text any clip, ellipsis or line clamp cuts counts as cut — a title (the hover) or a data-cut mark does not make it whole.

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { cutsOf, walkAccounts } from "../lib/accounts_names.mjs";

runCase(async () => {
  const walked = await walkAccounts();
  if (walked.why) return cannotRun(walked.why + " — the walk's reading, never a finding");
  const found = [];
  for (const probe of walked.probes) found.push(...cutsOf(probe, "row"));
  if (found.length) return broken(found.join("; "));
  return held("every account row's sign-in address lay whole, with no clip over it, at 1440 and 390 wide");
});
