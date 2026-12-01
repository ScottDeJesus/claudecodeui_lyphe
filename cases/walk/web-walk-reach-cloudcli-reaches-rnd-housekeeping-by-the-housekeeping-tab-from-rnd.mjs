// protects: walk/screens.toml, src/shared/constants.ts, src/modules/rnd/RndPlace.tsx, src/modules/arete/HousekeepingStation.tsx
// writes: none
//
// THE HOUSEKEEPING FACE IS A SCREEN OF THE WALK DICTIONARY (housekeeping-tab, phase 7, seam J; INV-11928). walk/screens.toml holds
// [screen.rnd-housekeeping], reached from rnd by a press on the Housekeeping tab, and the Autopilot entry's says line names the face;
// ~/.claude/scripts/web-walk reach cloudcli rnd-housekeeping opens it on the running dev app and answers it reached, its landmark seen.
// reach tells nothing, and every picture and report it writes is put under this case's scratch folder, removed at the end.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const WEB = path.join(os.homedir(), ".claude", "scripts", "web-walk");
const SCREEN = "rnd-housekeeping";
const SCRATCH_PREFIX = "case-reach-rnd-housekeeping-";

function run(args, env, timeout) {
  return new Promise((resolve) => {
    execFile(WEB, args, { cwd: os.homedir(), env, timeout, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
      resolve({ code: error ? (typeof error.code === "number" ? error.code : String(error.code)) : 0, stdout: String(stdout || ""), stderr: String(stderr || "") });
    });
  });
}

function blocks(text) {
  const found = {};
  const heads = [...text.matchAll(/^\[screen\.(?:"([^"]+)"|([A-Za-z0-9_-]+))\]\s*$/gm)];
  heads.forEach((m, i) => {
    const end = i + 1 < heads.length ? heads[i + 1].index : text.length;
    found[m[1] || m[2]] = text.slice(m.index + m[0].length, end).split(/^\[/m)[0];
  });
  return found;
}

runCase(async () => {
  let text;
  try { text = fs.readFileSync(path.join(ROOT, "walk", "screens.toml"), "utf8"); } catch { return broken("walk/screens.toml is not there"); }
  const screens = blocks(text);
  const wrong = [];
  const entry = screens[SCREEN];
  if (entry === undefined) wrong.push("walk/screens.toml holds no [screen." + SCREEN + "]");
  else {
    if (!/^from\s*=\s*"rnd"\s*$/m.test(entry)) wrong.push("[screen." + SCREEN + "] is not reached from rnd");
    if (!/role\s*=\s*"tab"\s*,\s*name\s*=\s*"Housekeeping"/.test(entry)) wrong.push("[screen." + SCREEN + "]'s steps press no Housekeeping tab");
  }
  const autopilot = Object.entries(screens).find(([, body]) => /^says\s*=\s*"Autopilot\b/m.test(body));
  if (!autopilot) wrong.push("walk/screens.toml holds no Autopilot entry");
  else if (!/^says\s*=\s*"[^"\n]*\bHousekeeping\b/m.test(autopilot[1])) wrong.push("the Autopilot entry [screen." + autopilot[0] + "]'s says line does not name Housekeeping");
  if (wrong.length > 0) return broken(wrong.join("; "));

  const out = fs.mkdtempSync(path.join(os.tmpdir(), SCRATCH_PREFIX));
  try {
    const env = { ...process.env, WEB_WALK_OUT: out };
    const reached = await run(["reach", "cloudcli", SCREEN], env, 150000);
    if (reached.code === "ENOENT") return cannotRun("the web-walk command is not at " + WEB);
    const said = (reached.stdout + "\n" + reached.stderr).split("\n").filter((l) => l.includes(SCREEN));
    if (!said.length) {
      const all = (reached.stdout + " " + reached.stderr).trim();
      if (/app-down|ECONNREFUSED|not answering/i.test(all)) return cannotRun("the dev app is not up for reach: " + all.slice(-240));
      return broken("reach printed no line for " + SCREEN + " (exit " + reached.code + "): " + all.slice(-240));
    }
    const line = said[said.length - 1].trim();
    if (/\bnot\b|unreached|fail/i.test(line) || !/reached/i.test(line)) {
      if (/app-down|sign-in/i.test(line)) return cannotRun("the dev app could not be opened: " + line.slice(0, 240));
      return broken("reach: " + line.slice(0, 300));
    }
    return held("[screen." + SCREEN + "] is reached from rnd by the Housekeeping tab, the Autopilot entry names the face, and reach answered: " + line.slice(0, 200));
  } finally {
    if (path.basename(out).startsWith(SCRATCH_PREFIX)) fs.rmSync(out, { recursive: true, force: true });
  }
});
