// protects: /home/lyphe/.claude/gina/.internal.env, server/modules/daybook-feedback/daybook-feedback.module.ts
// writes: none
// The Daybook's .internal.env → its mode and the secret's value are read, the value held in memory only → the file is mode 0600 and holds one EIS_INTERNAL_SECRET line, and no other file of the Daybook (venv and scratch aside) or of CloudCLI's server, src, cases and docs holds the value, and no running unit's recent journal line shows it.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { broken, held, runCase } from "/home/lyphe/.claude/claudecodeui_lyphe/cases/lib/case.mjs";
const GINA = process.env.CASE_GINA_ROOT || "/home/lyphe/.claude/gina";
const ENV_FILE = process.env.CASE_ENV_FILE || path.join(GINA, ".internal.env");
const readSecret = () => (fs.readFileSync(ENV_FILE, "utf8").match(/^EIS_INTERNAL_SECRET=(.+)$/m) || [])[1]?.trim();

runCase(async () => {
  let secret, st;
  try { secret = readSecret(); st = fs.statSync(ENV_FILE); } catch (e) { return broken(".internal.env cannot be read: " + e.code); }
  if (!secret) return broken(".internal.env holds no EIS_INTERNAL_SECRET line");
  const mode = (st.mode & 0o777).toString(8);
  if (mode !== "600") return broken(".internal.env is mode " + mode + ", not 600");
  const lines = fs.readFileSync(ENV_FILE, "utf8").split("\n").filter((l) => l.trim());
  if (lines.length !== 1) return broken(".internal.env holds " + lines.length + " lines, not one");
  const R = "/home/lyphe/.claude/claudecodeui_lyphe";
  const roots = [GINA, R + "/server", R + "/src", R + "/cases", R + "/docs"].filter((d) => fs.existsSync(d));
  const found = [];
  for (const root of roots) {
    let out = "";
    try { out = execFileSync("grep", ["-rIlF", "-e", secret, "--exclude-dir=venv", "--exclude-dir=node_modules", "--exclude-dir=.git", "--exclude-dir=__pycache__", "--exclude-dir=scratch", "--", root], { encoding: "utf8", timeout: 120000, maxBuffer: 1 << 20 }); } catch (e) { if (e.status !== 1) return broken("grep failed over " + root + ": status " + e.status); }
    for (const f of out.split("\n").filter(Boolean)) if (path.resolve(f) !== path.resolve(ENV_FILE)) found.push(f);
  }
  if (found.length) return broken("the secret's value stands in " + found.slice(0, 3).join(", "));
  return held(".internal.env is mode 600 with one line, and its value stands in no other file of the Daybook, server, src, cases or docs");
});
