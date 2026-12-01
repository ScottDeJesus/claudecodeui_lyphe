// protects: server/modules/arete/arete.routes.ts, server/modules/arete/arete.module.ts, server/index.ts, /home/lyphe/.claude/hooks/dispatcher/cmd/housekeeping.py, /home/lyphe/.claude/hooks/dispatcher/arete_config.py
// writes: none
// The housekeeping mount's settings door (housekeeping-tab, phase 5, seam I; MAN-10457 "Fences only shape argv; every range and
// name is the verb's to refuse"): a minutes the verb refuses comes back 409 in the verb's own sentence; exclude is fenced as include
// is (a list of globs, none holding a comma), so a bare string or a comma answers 400 having run nothing; the arete mount takes no
// exclude. Every request is refused, so charters/housekeeping.toml and charters/arete.toml are read before and after and must not move.
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { api } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const BIN = path.join(os.homedir(), ".claude", "scripts", "dispatcher");
const CONFIGS = ["housekeeping.toml", "arete.toml"].map((f) => path.join(os.homedir(), ".claude", "charters", f));

function verb(args) {
  return new Promise((resolve) => {
    execFile(BIN, args, { cwd: os.homedir(), timeout: 60000 }, (error, stdout, stderr) => resolve({ error: error, out: String(stdout || "") + String(stderr || "") }));
  });
}
const bytes = async () => Promise.all(CONFIGS.map((f) => readFile(f, "utf8").catch(() => null)));

runCase(async () => {
  const before = await bytes();
  if (before[0] === null) return cannotRun("charters/housekeeping.toml is not on disk");
  const cli = await verb(["housekeeping", "config", "--minutes", "5"]);
  const sentence = cli.out.trim().split("\n").filter(Boolean).pop() || "";
  if (!cli.error || !sentence.startsWith("REFUSED housekeeping config")) return cannotRun("dispatcher housekeeping config --minutes 5 did not refuse: " + sentence.slice(0, 160));
  const wrong = [];
  const r = await api("/api/housekeeping/settings", { method: "PUT", body: { minutes: 5 } });
  if (r.status !== 409) wrong.push("PUT {minutes: 5} answered " + r.status + " (" + String(r.text || "").slice(0, 120) + "), not 409");
  else if (String(r.text || "").indexOf(sentence) === -1) wrong.push("the 409 says " + String(r.text).slice(0, 200) + ", not " + JSON.stringify(sentence));
  for (const [door, body] of [["/api/housekeeping/settings", { exclude: "**/*.tmp" }], ["/api/housekeeping/settings", { exclude: ["a,b"] }], ["/api/arete/settings", { exclude: ["**/*.tmp"] }]]) {
    const f = await api(door, { method: "PUT", body });
    if (f.status !== 400) wrong.push("PUT " + door + " " + JSON.stringify(body) + " answered " + f.status + ", not 400");
  }
  const after = await bytes();
  CONFIGS.forEach((f, i) => { if (before[i] !== after[i]) wrong.push(path.basename(f) + " changed under refused writes"); });
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("PUT {minutes: 5} answered 409 with " + JSON.stringify(sentence) + "; exclude as a string, with a comma, and on the arete mount answered 400; both configs unchanged");
});
