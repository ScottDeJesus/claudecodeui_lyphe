// protects: server/modules/agent-launch/agent-launch.service.ts, src/modules/agent-launch/hooks/useAgentLaunch.ts, /home/lyphe/.claude/hooks/launch_table/profiles.py
// writes: none
//
// A PROFILE REACHES A LAUNCH ONLY BY BEING LOADED INTO launch.toml (INV-5703). `launch_profiles.json` has one reader and writer,
// `hooks/launch_table/profiles.py`: no spawn seam, generator or dispatcher module opens it, and CloudCLI keeps no profile of its
// own (no file in the agent-launch server module, no browser storage in the agent-launch client code). A reading of the code.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const HOME = os.homedir();
const CLAUDE = path.join(HOME, ".claude");
const REPO = path.join(CLAUDE, "claudecodeui_lyphe");

runCase(async () => {
  const profiles = path.join(CLAUDE, "hooks", "launch_table", "profiles.py");
  if (!fs.existsSync(profiles)) return cannotRun("hooks/launch_table/profiles.py is not on this box");
  const wrong: string[] = [];
  const grep = (args: string[]) => {
    try { return execFileSync("grep", args, { encoding: "utf8", maxBuffer: 1 << 26 }).split("\n").filter(Boolean); } catch (error: any) { return error.status === 1 ? [] : (() => { throw error; })(); }
  };
  const hits = grep(["-rlI", "--include=*.py", "--include=*.sh", "--include=*.ts", "--include=*.tsx", "--include=*.mjs", "--include=*.js", "--include=*.toml",
    "--exclude-dir=node_modules", "--exclude-dir=__pycache__", "--exclude-dir=cases", "--exclude-dir=.verify", "--exclude-dir=state", "--exclude-dir=claudecodeui_lyphe", "--exclude-dir=.git", "--exclude-dir=projects", "--exclude-dir=plugins",
    "launch_profiles", path.join(CLAUDE, "hooks"), path.join(CLAUDE, "scripts"), path.join(CLAUDE, "charters")]);
  for (const hit of hits) {
    if (hit !== profiles && !hit.startsWith(path.join(CLAUDE, "hooks", "launch_table") + path.sep)) wrong.push(`${path.relative(CLAUDE, hit)} names launch_profiles`);
    else if (hit !== profiles) wrong.push(`${path.relative(CLAUDE, hit)} names launch_profiles beside profiles.py`);
  }
  const cloud = grep(["-rlIE", "launch_profiles|localStorage|sessionStorage|indexedDB|node:fs|from 'fs'|writeFile|readFile", path.join(REPO, "server", "modules", "agent-launch"), path.join(REPO, "src", "modules", "agent-launch"), path.join(REPO, "src", "shared", "agent-launch-types.ts")]);
  for (const hit of cloud) wrong.push(`${path.relative(REPO, hit)} touches a file or browser storage`);
  if (wrong.length > 0) return broken(wrong.join("; ").slice(0, 900));
  return held("only launch_table/profiles.py names launch_profiles in the house's hooks, scripts and charters, and CloudCLI's agent-launch module and client code touch no file or browser storage");
});
