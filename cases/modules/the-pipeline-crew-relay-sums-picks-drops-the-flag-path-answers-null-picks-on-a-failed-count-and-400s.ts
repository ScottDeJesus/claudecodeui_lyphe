// The crew relay (modular-pipelines--settings-row phase 3), over a stub dispatcher named by DISPATCHER_BIN so no live switch is read
// or set: GET runs `pipeline switch --json` and `pipeline picks --json` and answers { by, picks } with picks summed over every project
// and the switch's flag path dropped (INV-5703); a picks act that fails answers picks: null and the word still answers; PUT odysseus
// runs `pipeline switch odysseus --json` and answers the word read back; a by that is neither word is a 400 before the stub is run.
//
// protects: server/modules/settings/pipeline-crew.ts, server/modules/dispatcher/dispatcher-verb.service.ts
// writes: none

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { broken, held, runCase } from "../lib/case.mjs";

const MODULE = "/home/lyphe/.claude/claudecodeui_lyphe/server/modules/settings/pipeline-crew.ts";
const PREFIX = path.join(os.tmpdir(), "case-pipeline-crew-");

runCase(async (t) => {
  const dir = fs.mkdtempSync(PREFIX);
  t.defer(() => { if (dir.startsWith(PREFIX)) fs.rmSync(dir, { recursive: true, force: true }); });
  const log = path.join(dir, "calls");
  const mode = path.join(dir, "picks-mode");
  const stub = path.join(dir, "dispatcher");
  fs.writeFileSync(stub, [
    "#!/bin/sh",
    'echo "$*" >> "' + log + '"',
    'if [ "$2" = switch ]; then w=script; [ "$3" = odysseus ] && w=odysseus; printf \'{"crew_by": "%s", "flag": "/tmp/stub/pipeline_crew.flag"}\\n\' "$w"; exit 0; fi',
    'if [ "$(cat "' + mode + '")" = fail ]; then echo "Traceback (most recent call last):" >&2; exit 3; fi',
    'echo \'{"projects": [{"project": "A", "launches": 4, "same": 3, "differ": []}, {"project": "B", "launches": 2, "same": 2, "differ": []}]}\'',
  ].join("\n") + "\n", { mode: 0o755 });
  process.env.DISPATCHER_BIN = stub;
  const crew = await import(MODULE);
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").filter(Boolean) : []);

  fs.writeFileSync(mode, "ok");
  const got = await crew.getPipelineCrewState();
  if (JSON.stringify(got) !== JSON.stringify({ by: "script", picks: { recorded: 6, same: 5 } })) return broken("GET over the stub answered " + JSON.stringify(got) + ", not { by: script, picks: { recorded: 6, same: 5 } }");
  const asked = calls().sort().join(" | ");
  if (asked !== "pipeline picks --json | pipeline switch --json") return broken("GET ran the dispatcher as [" + asked + "]");

  fs.writeFileSync(mode, "fail");
  let failed;
  try { failed = await crew.getPipelineCrewState(); } catch (error) { return broken("GET with a failing picks act threw: " + error.message); }
  if (JSON.stringify(failed) !== JSON.stringify({ by: "script", picks: null })) return broken("GET with a failing picks act answered " + JSON.stringify(failed) + ", not { by: script, picks: null }");

  fs.writeFileSync(mode, "ok");
  fs.writeFileSync(log, "");
  const set = await crew.setPipelineCrewState("odysseus");
  if (set.by !== "odysseus" || "flag" in set) return broken("PUT odysseus answered " + JSON.stringify(set));
  if (!calls().includes("pipeline switch odysseus --json")) return broken("PUT odysseus ran [" + calls().join(" | ") + "], no `pipeline switch odysseus --json`");

  fs.writeFileSync(log, "");
  let status = null;
  try { await crew.setPipelineCrewState("nobody"); } catch (error) { status = error.statusCode ?? error.status ?? null; }
  if (status !== 400) return broken("PUT nobody ended with status " + status + ", not a 400");
  if (calls().length !== 0) return broken("PUT nobody ran the dispatcher: [" + calls().join(" | ") + "]");
  return held("over the stub: GET { by: script, picks: 6/5 } with no flag path; failed picks -> picks null beside the word; PUT odysseus ran switch odysseus; PUT nobody 400 with the stub never run");
});
