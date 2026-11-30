// stepsFor plans the three shelves as it did before the shelf table: under a scratch HOME, one step each at
// <HOME>/.claude/CLAUDE.md (append), RULES.md (section under '## Rules', title '# RULES.md') and REQUIREMENTS.md
// (section under '## Requirements', title '# REQUIREMENTS.md'), each mustExist and readOnly. The approve door's
// writes depend on it, and its paths and headings now come from SHELVES and shelfPath.
//
// protects: server/modules/memory-intake/memory-plan.ts
// writes: none

import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const PLAN = "../../server/modules/memory-intake/memory-plan.ts";
const WANT: Array<[string, string, string, string | null, string | null]> = [
  ["claude", "CLAUDE.md", "append", null, null],
  ["rules", "RULES.md", "section", "## Rules", "# RULES.md"],
  ["requirements", "REQUIREMENTS.md", "section", "## Requirements", "# REQUIREMENTS.md"],
];

runCase(async (t: unknown) => {
  const dir = await scratchDir(t, "steps-for");
  process.env.HOME = dir;
  process.env.DATABASE_PATH = path.join(dir, "auth.db");
  const plan: any = await import(PLAN);
  for (const [target, file, kind, anchor, title] of WANT) {
    const steps = plan.stepsFor(target, null, "case shelf rule", "- a case shelf rule", null);
    if (!Array.isArray(steps) || steps.length !== 1) return broken("stepsFor('" + target + "') planned " + JSON.stringify(steps).slice(0, 200) + ", not one step");
    const step = steps[0];
    const where = path.join(dir, ".claude", file);
    if (step.path !== where) return broken("stepsFor('" + target + "') writes " + step.path + ", not " + where);
    if (step.kind !== kind) return broken("stepsFor('" + target + "') is a " + step.kind + " step, not " + kind);
    if ((step.anchor ?? null) !== anchor) return broken("stepsFor('" + target + "') lands under " + JSON.stringify(step.anchor) + ", not " + JSON.stringify(anchor));
    if ((step.title ?? null) !== title) return broken("stepsFor('" + target + "') carries the title " + JSON.stringify(step.title) + ", not " + JSON.stringify(title));
    if (step.mustExist !== true || step.readOnly !== true) return broken("stepsFor('" + target + "') is mustExist " + step.mustExist + " and readOnly " + step.readOnly + ", not both true");
  }
  return held("stepsFor plans CLAUDE.md append, RULES.md section under ## Rules and REQUIREMENTS.md section under ## Requirements, all under the call's HOME, mustExist and readOnly");
});
