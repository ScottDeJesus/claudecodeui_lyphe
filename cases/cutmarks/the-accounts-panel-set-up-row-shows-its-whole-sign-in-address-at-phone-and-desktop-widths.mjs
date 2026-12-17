// THE SET-UP ROW OF A LIVE IDENTITY SHOWS ITS WHOLE SIGN-IN ADDRESS (card c-2799): CandidateRow drew the name as one truncate line beside its ring, with only a hover title for the rest.
//
// protects: src/modules/accounts/ClaudeAccountRowViews.tsx
// writes: none
//
// The name of the live identity the store does not hold yet is read. The running app is walked at 1440x900 and 390x844 with GET /api/accounts answered with made-up accounts (lib/accounts_names.mjs): nothing is written.
// Judged by what the page measures: a text any clip, ellipsis or line clamp cuts counts as cut — a title (the hover) or a data-cut mark does not make it whole.

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { cutsOf, walkAccounts } from "../lib/accounts_names.mjs";

runCase(async () => {
  const walked = await walkAccounts();
  if (walked.why) return cannotRun(walked.why + " — the walk's reading, never a finding");
  const found = [];
  for (const probe of walked.probes) found.push(...cutsOf(probe, "candidate"));
  if (found.length) return broken(found.join("; "));
  return held("the live identity's sign-in address lay whole, with no clip over it, at 1440 and 390 wide");
});
