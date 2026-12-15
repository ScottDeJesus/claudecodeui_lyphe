// protects: server/modules/apps/apps.service.ts, server/modules/apps/apps.dividers.ts, server/modules/apps/apps.routes.ts, docs/plans/application-switcher.plan.md
// writes: none
//
// The app registry has a reorder verb (apps.dividers.ts moveRow, served at POST /api/apps/:id/move). Every place that states the
// module's order rule must say so: apps.service.ts's module docstring and docstore row MAN-480 ("The registry file") say the order
// is the file's, never sorted, set by the drawer's move or by editing the file, and neither says "no reorder verb". The plan's rule 4
// (docs/plans/application-switcher.plan.md, the build's record) is kept and still says file order with no sorting. Read with
// docstore get; nothing is written.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SERVICE = path.join(REPO, "server/modules/apps/apps.service.ts");
const DIVIDERS = path.join(REPO, "server/modules/apps/apps.dividers.ts");
const ROUTES = path.join(REPO, "server/modules/apps/apps.routes.ts");
const PLAN = path.join(REPO, "docs/plans/application-switcher.plan.md");
const DOCSTORE = path.join(os.homedir(), ".claude/scripts/docstore");
const NO_VERB = /no reorder verb/i;
const NEVER_SORTED = /no sorting|never sort|not sorted|unsorted/i;
const NAMES_MOVE = /\bmov(?:e|es|ing)\b|moveRow|\/:id\/move/i;
const NAMES_HAND = /text editor|by hand|editing the file|edit(?:s|ing)? (?:the|that) file|hand-edit/i;

const readOr = (file) => { try { return fs.readFileSync(file, "utf8"); } catch { return null; } };

/** The faults of one statement of the order rule: it must name the move and hand-editing, say never sorted, and not deny a verb. */
function orderFaults(place, text) {
  const faults = [];
  if (NO_VERB.test(text)) faults.push(place + " still says \"no reorder verb\"");
  if (!NAMES_MOVE.test(text)) faults.push(place + " does not name the drawer's move");
  if (!NAMES_HAND.test(text)) faults.push(place + " does not say the file can be edited by hand");
  if (!NEVER_SORTED.test(text)) faults.push(place + " no longer says the order is never sorted");
  return faults;
}

runCase(async () => {
  const service = readOr(SERVICE);
  const dividers = readOr(DIVIDERS);
  const routes = readOr(ROUTES);
  const plan = readOr(PLAN);
  const faults = [];
  if (service === null) return broken("server/modules/apps/apps.service.ts is not there");
  if (dividers === null || !/\bmoveRow\b/.test(dividers)) faults.push("apps.dividers.ts has no moveRow (the verb the docs describe is gone)");
  if (routes === null || !/\/:id\/move/.test(routes)) faults.push("apps.routes.ts serves no /:id/move");

  const doc = /\/\*\*([\s\S]*?)\*\//.exec(service.slice(0, service.search(/^const |^function |^export /m) + 1 || service.length));
  if (!doc) faults.push("apps.service.ts has no module docstring");
  else faults.push(...orderFaults("apps.service.ts docstring", doc[1].replace(/^\s*\*\s?/gm, "").replace(/\s+/g, " ")));

  const answer = spawnSync(DOCSTORE, ["get", "MAN-480", "--text"], { encoding: "utf8", timeout: 30000 });
  if (answer.error) return cannotRun("docstore would not run: " + String(answer.error.message ?? answer.error));
  if (answer.status !== 0) faults.push("MAN-480 is retired or unknown (docstore get exit " + answer.status + ")");
  else {
    const body = answer.stdout.replace(/\s+/g, " ");
    const bullet = /\*\*Order is[\s\S]*?(?= - \*\*|The seed|$)/i.exec(body);
    if (NO_VERB.test(body)) faults.push("MAN-480 still says \"no reorder verb\"");
    if (!bullet) faults.push("MAN-480 has no order bullet");
    else faults.push(...orderFaults("MAN-480's order bullet", bullet[0]).filter((f) => !/no reorder verb/.test(f)));
  }

  if (plan === null) faults.push("docs/plans/application-switcher.plan.md is not there");
  else if (!/\*\*Order is file order\.\*\*[^\n]*No sorting/.test(plan)) faults.push("the plan's rule 4 no longer says file order with no sorting");

  if (faults.length) return broken(faults.join("; ").slice(0, 390));
  return held("apps.service.ts's docstring and MAN-480 name the drawer's move and hand-editing, say never sorted, deny no verb; moveRow and /:id/move stand; the plan's rule 4 is kept");
});