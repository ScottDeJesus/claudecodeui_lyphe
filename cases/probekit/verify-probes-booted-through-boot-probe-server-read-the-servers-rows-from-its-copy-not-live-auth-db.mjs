// protects: .verify/account-chat-launch.sh, .verify/chat-busy-ledger.sh, .verify/chat-idle-restore.sh, .verify/code-mode-compaction.sh, .verify/compaction-handover.sh, .verify/compaction-handover-whole.sh, .verify/compaction-opening-history.sh, .verify/custom-compaction-readback.mjs, .verify/custom-compaction-whole.sh, .verify/probe-error-result.sh, .verify/probe-first-turn-resume.sh, .verify/trailing-old-message-before.sh, .verify/whole-account-switch.sh
// writes: none
//
// Since boot_probe_server runs its server on the per-port copy $APPS_AUTH_DB (scripts/apps-probe-env.sh), a .verify probe
// that reads its server's rows from the live ~/.cloudcli/auth.db reads rows that server never wrote there, and reports
// wrongly. Every .verify file that sources scripts/apps-probe-env.sh is read from disk; each code line (not a comment)
// naming the live auth.db is a place that fails, unless it only reads the schema (pragma) or takes a backup.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = "/home/lyphe/.claude/claudecodeui_lyphe";
const LIVE = /\.cloudcli\/auth\.db|['"]\.cloudcli['"]\s*,\s*['"]auth\.db['"]/;
const ALLOWED = /pragma|\.backup/i;
const COMMENT = /^\s*(#|\/\/|\*)/;

runCase(async () => {
  const dir = path.join(REPO, ".verify");
  const files = fs.readdirSync(dir).filter((f) => /\.(sh|mjs|ts|js)$/.test(f)).sort();
  const sourcers = files.filter((f) => fs.readFileSync(path.join(dir, f), "utf8").includes("apps-probe-env"));
  const wrong = [];
  for (const f of sourcers) {
    fs.readFileSync(path.join(dir, f), "utf8").split("\n").forEach((line, i) => {
      if (LIVE.test(line) && !COMMENT.test(line) && !ALLOWED.test(line)) wrong.push(".verify/" + f + ":" + (i + 1) + " reads the live auth.db");
    });
  }
  if (!sourcers.length) return broken("no .verify file sources scripts/apps-probe-env.sh — the case lost its ground");
  if (wrong.length) return broken(wrong.join("; "));
  return held(sourcers.length + " .verify probes boot through apps-probe-env.sh and none reads its server's rows from the live auth.db");
});
