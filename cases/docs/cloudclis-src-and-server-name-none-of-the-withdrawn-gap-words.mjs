// protects: src/shared/types.ts, server/shared/types.ts, server/modules/dispatcher/dispatcher-plan.reader.ts, server/modules/dispatcher/dispatcher-endings.service.ts, src/modules/dispatcher/PlanDecided.tsx, src/modules/dispatcher/PlanFace.tsx, src/modules/dispatcher/dispatcherState.ts, src/modules/dispatcher/planningPress.ts, src/modules/roadmap/utils/stackLayout.ts, src/shared/roadmap-types.ts, server/shared/roadmap-types.ts, server/modules/companion/eyes/panel-words.ts
// writes: none
// gaps-finish-in-the-feature, phase 6: feature work is finished inside the feature, so CloudCLI no longer reads or draws a
// gap: DispatcherGap and open_gaps, gapsSince and gapOf, the gaps and gap-needs-you statuses, PlanDecided's NO_GAPS and the
// gap-round ending went whole (healed means deleted), and so did the step.gaps / status.gaps locale keys, in the
// locale and in every copy of it (the companion's panel-words.ts). The repo's src/ and server/ are searched for every one of those
// names the way the phase showed it, grep -rnE over the working tree; nothing may print.

import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WITHDRAWN = "gap-needs-you|open_gaps|step\\.gaps\\b|status\\.gaps\\b|DispatcherGap|gapsSince|'gap-round'|\\bgapOf\\b|\\bNO_GAPS\\b";

runCase(async () => {
  const found = await new Promise((resolve) => {
    execFile("grep", ["-rnE", WITHDRAWN, "src", "server"], { cwd: REPO, timeout: 60000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
      resolve({ code: error ? (typeof error.code === "number" ? error.code : -1) : 0, out: String(stdout), err: String(stderr) }));
  });
  if (found.code === 1) return held("grep -rnE over src/ and server/ found none of DispatcherGap, open_gaps, gapsSince, gapOf, NO_GAPS, gap-needs-you, 'gap-round' or the step.gaps / status.gaps locale keys");
  if (found.code !== 0) return cannotRun("grep did not run over src/ and server/: " + (found.err.split("\n")[0] || "exit " + found.code));
  const lines = found.out.trim().split("\n");
  return broken(lines.length + " line(s) still name a withdrawn gap word, first: " + lines.slice(0, 2).map((l) => l.slice(0, 140)).join(" | "));
});
