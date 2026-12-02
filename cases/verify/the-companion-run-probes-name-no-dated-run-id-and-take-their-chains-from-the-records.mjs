// protects: .verify/companion-run-reads.mjs, .verify/companion-action-card-review.mjs
// writes: none
//
// The two companion probes that read the launcher's runs take their chains from the records, never by a fixed id. Both once named
// chain-kaylee--avatar--fill-...-d372 (and the run-reads probe chain-aa-reader-medium-ultra-...-d7ca); the launcher's cleanup
// deleted those folders from ~/.claude/state/dispatch-chains, readChainRun answered null, and the run-reads probe died with a
// TypeError before parts 1-4. This case reads both files line by line for a quoted dated run id (chain-... or dispatch-...
// ending -YYYYMMDD-HHMMSS-xxxx). HELD is none found, save an id marked no-such (one absent on purpose, for a refusal check);
// BROKEN names each file:line that pins one, with whether its record is still on disk. Nothing is written.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");
const PROBES = [".verify/companion-run-reads.mjs", ".verify/companion-action-card-review.mjs"];
const DATED_RUN_ID = /\b(?:chain|dispatch)-[a-z0-9-]+?-\d{8}-\d{6}-[0-9a-f]{4}\b/g;
const ABSENT_ON_PURPOSE = /no-such/;
const RECORDS = path.join(os.homedir(), ".claude", "state");

const recordState = (id) => {
  const root = id.startsWith("chain-") ? "dispatch-chains" : "dispatch-souls";
  return fs.existsSync(path.join(RECORDS, root, id)) ? "record still on disk" : "record gone";
};

runCase(async () => {
  const pinned = [];
  for (const probe of PROBES) {
    const lines = fs.readFileSync(path.join(REPO, probe), "utf8").split("\n");
    lines.forEach((line, at) => {
      for (const id of line.match(DATED_RUN_ID) ?? []) {
        if (!ABSENT_ON_PURPOSE.test(id)) pinned.push(probe + ":" + (at + 1) + " " + id + " (" + recordState(id) + ")");
      }
    });
  }
  if (pinned.length === 0) return held("neither " + PROBES.join(" nor ") + " pins a dated run id");
  return broken(pinned.length + " pinned run id(s): " + pinned.join("; "));
});
