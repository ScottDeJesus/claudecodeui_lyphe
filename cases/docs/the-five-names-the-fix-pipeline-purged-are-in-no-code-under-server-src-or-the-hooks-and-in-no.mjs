// protects: server/modules/cerberus/diagnosis/diagnosis-launch.ts, server/modules/cerberus/red-watch.service.ts, server/modules/cerberus/fix/fix-pipeline.service.ts, /home/lyphe/.claude/hooks/dispatcher/bug_place.py
// writes: none
//
// HEALED MEANS DELETED (cerberus--fix-pipeline). The plan purged five names with every mention: the old sort note of a
// Cerberus ticket, the watch's old filing module, and the diagnosis model's old resolver, default and env word. None may
// come back in the code under server/ and src/ or in the house's hooks, and no docstore row may still say one. The
// search is by words, so a row it returns counts only when its title or body holds the name itself.

import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = "/home/lyphe/.claude/claudecodeui_lyphe";
const HOOKS = path.join(os.homedir(), ".claude", "hooks");
const DOCSTORE = path.join(os.homedir(), ".claude", "scripts", "docstore");
const NAMES = ["CERBERUS_SORT_NOTE", "red-watch-tickets", "resolveDiagnosisModel", "DEFAULT_DIAGNOSIS_MODEL", "CERBERUS_DIAG_MODEL"];

const run = (file, args) => spawnSync(file, args, { cwd: ROOT, encoding: "utf8", timeout: 90000, maxBuffer: 16 * 1024 * 1024 });

runCase(async () => {
  const wrong = [];
  const grep = run("grep", ["-rn", NAMES.join("\\|"), "server", "src", HOOKS]);
  if (grep.error) return cannotRun("grep would not run — " + grep.error.message);
  const hits = String(grep.stdout).split("\n").filter(Boolean);
  if (hits.length > 0) wrong.push(hits.length + " line(s) still name them: " + hits.slice(0, 3).map((line) => line.slice(0, 160)).join(" | "));
  for (const name of NAMES) {
    const found = run(DOCSTORE, ["search", name]);
    let rows;
    try {
      rows = JSON.parse(found.stdout).rows;
    } catch {
      return cannotRun("docstore search " + name + " did not answer JSON — " + String(found.stderr).split("\n")[0]);
    }
    for (const row of rows) {
      let whole;
      try {
        whole = JSON.parse(run(DOCSTORE, ["get", row.token]).stdout).row;
      } catch {
        continue;
      }
      if ((String(whole.title) + "\n" + String(whole.body)).includes(name)) wrong.push("docstore row " + row.token + " still names " + name);
    }
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("grep over server, src and the hooks prints nothing for the five names, and no row docstore search returns for them holds one");
});
