// protects: server/modules/arete/arete.routes.ts, server/modules/arete/arete-lines.ts, server/index.ts, /home/lyphe/.claude/hooks/dispatcher/cmd/housekeeping.py
// writes: none
// The housekeeping mount's Bring back door (housekeeping-tab, phase 5, seam I): POST /removals/:id/restore takes a plain positive
// decimal id and runs dispatcher housekeeping restore <id>; any other id answers 400 having run nothing; an id no removal holds is
// the verb's to refuse, answered 409 in its own sentence; the arete mount (a list line) has no such door. Every request is refused,
// so nothing is written.
import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { api } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const BIN = path.join(os.homedir(), ".claude", "scripts", "dispatcher");
const UNHELD = "999999999";

function verb(args) {
  return new Promise((resolve) => {
    execFile(BIN, args, { cwd: os.homedir(), timeout: 60000 }, (error, stdout, stderr) => resolve({ error: error, out: String(stdout || "") + String(stderr || "") }));
  });
}

runCase(async () => {
  const wrong = [];
  for (const id of ["abc", "0", "-2", "1.5"]) {
    const r = await api("/api/housekeeping/removals/" + encodeURIComponent(id) + "/restore", { method: "POST", body: {} });
    if (r.status !== 400) wrong.push("restore of id " + JSON.stringify(id) + " answered " + r.status + ", not 400");
  }
  const cli = await verb(["housekeeping", "restore", UNHELD]);
  const sentence = cli.out.trim().split("\n").filter(Boolean).pop() || "";
  if (!cli.error || !sentence.startsWith("REFUSED housekeeping restore")) return cannotRun("dispatcher housekeeping restore " + UNHELD + " did not refuse: " + sentence.slice(0, 160));
  const r = await api("/api/housekeeping/removals/" + UNHELD + "/restore", { method: "POST", body: {} });
  if (r.status !== 409) wrong.push("restore of unheld id " + UNHELD + " answered " + r.status + " (" + String(r.text || "").slice(0, 120) + "), not 409");
  else if (String(r.text || "").indexOf(sentence) === -1) wrong.push("the 409 says " + String(r.text).slice(0, 200) + ", not " + JSON.stringify(sentence));
  const a = await api("/api/arete/removals/1/restore", { method: "POST", body: {} });
  if (a.status !== 404) wrong.push("POST /api/arete/removals/1/restore answered " + a.status + ", not 404");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("abc, 0, -2 and 1.5 answered 400; id " + UNHELD + " answered 409 with " + JSON.stringify(sentence) + "; the arete mount has no restore door (404)");
});
