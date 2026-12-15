// A launch whose brief opens with a Code Mode charter and then names its task is read as that task line, never the tools preamble.
//
// protects: server/modules/dispatch-souls/soul-launch.transport.ts, /home/lyphe/.claude/hooks/plan_runner/code_mode/words.py
// writes: none
//
// No model call. The charters come from the real words.py; the launch directories are scratch folders the case removes.

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const ROOT = "/home/lyphe/.claude/claudecodeui_lyphe";
const TRANSPORT = ROOT + "/server/modules/dispatch-souls/soul-launch.transport.ts";
const SERVICE = ROOT + "/server/modules/dispatch-souls/soul-launch.service.ts";
const WORDS = "/home/lyphe/.claude/hooks/plan_runner/code_mode/words.py";
const PREAMBLE = "You have two tools";
const CATALOGUE = "shadow-api: search_jobs({query?, limit?}) · get_job_detail({job_id})\n\nYou read and search; file what you find with bash() and the bug file verb.\n\n";
const RULEBOOK = "\n\n# The bug hunters' rulebook\n\n### What you may do\n\n- You only search. You change nothing.\n";
const PY = [
  "import sys, json",
  "sys.path[:0] = ['/home/lyphe/.claude/hooks', '/home/lyphe/.claude/hooks/plan_runner']",
  "from code_mode import words",
  "print(json.dumps({'hunters': words.head('hunters', [], []), 'builders': words.head('builders', [], []), 'chats': words.charter('chats')}))",
].join("\n");

const firstLine = (error: any) => String(error && error.message ? error.message : error).split("\n")[0];

/** The real charters of words.py, as the runner builds them; null with the reason when python would not give them. */
function charters(): { ok: any; why: string } {
  const ran = spawnSync("python3", ["-I", "-c", PY], { encoding: "utf8", timeout: 60000 });
  if (ran.status !== 0) return { ok: null, why: "python3 on words.py exited " + ran.status + ": " + String(ran.stderr).trim().split("\n").slice(-1)[0] };
  try {
    const got = JSON.parse(String(ran.stdout).trim().split("\n").slice(-1)[0]);
    for (const kind of ["hunters", "builders", "chats"]) {
      if (typeof got[kind] !== "string" || !got[kind].startsWith(kind === "chats" ? "Your file and shell work goes through two tools" : PREAMBLE)) return { ok: null, why: WORDS + " gives the " + kind + " charter no longer opening on its tools line; the case needs its charters updated" };
    }
    return { ok: got, why: "" };
  } catch (error) {
    return { ok: null, why: "words.py's charters did not parse: " + firstLine(error) };
  }
}

/** One launch directory the way the launcher lays it out: spec.json naming brief_path, brief.md, and a receipt. */
function launchDir(root: string, name: string, brief: string, agent: string): string {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "brief.md"), brief);
  const startedAt = Math.floor(Date.now() / 1000) - 5;
  fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify({ started_at: startedAt, brief_path: path.join(dir, "brief.md"), role: "Hunter", agent, launched_by: null }));
  fs.writeFileSync(path.join(dir, "result.json"), JSON.stringify({ status: "ok", ended_at: startedAt + 3 }));
  return dir;
}

const TASK = "Iris: hunt ui — CloudCLI";

runCase(async (t: any) => {
  const made = charters();
  if (!made.ok) return cannotRun(made.why);
  let transport: any;
  try { transport = await import(TRANSPORT); } catch (error) { return broken(TRANSPORT + " does not load: " + firstLine(error)); }
  if (typeof transport.readLaunchFiles !== "function") return broken(TRANSPORT + " exports no readLaunchFiles");
  const root = await scratchDir(t, "code-mode-brief");
  const briefs: Array<[string, string, string]> = [
    ["the hunters' charter (words.head('hunters'))", made.ok.hunters + TASK + RULEBOOK, TASK],
    ["the hunters' charter with a tool catalogue under it", made.ok.hunters + CATALOGUE + TASK + RULEBOOK, TASK],
    ["the builders' and reviewers' charter (words.head('builders'))", made.ok.builders + TASK + RULEBOOK, TASK],
    ["the chats' charter (words.charter('chats'))", made.ok.chats + "\n" + TASK + RULEBOOK, TASK],
    ["a brief with no charter", "Fix the login redirect\n\nThe details follow.\n", "Fix the login redirect"],
    ["a brief that opens on a banner block", "Standing orders:\n- read first\n- write last\nFix the login redirect\n", "Fix the login redirect"],
  ];
  const wrong: string[] = [];
  briefs.forEach(([label, brief, want], index) => {
    const dir = launchDir(root, "dispatch-iris-20261215-08000" + index + "-aaa" + index, brief, "iris");
    const got = String(transport.readLaunchFiles(dir, path.basename(dir)).briefLine);
    if (got !== want) wrong.push(label + ": briefLine is \"" + got.slice(0, 70) + "\", not \"" + want + "\"");
  });
  if (wrong.length > 0) return broken("readBriefLine (server/modules/dispatch-souls/soul-launch.transport.ts) reads the wrong line from the charters of /home/lyphe/.claude/hooks/plan_runner/code_mode/words.py — " + wrong.join("; "));
  return held("every Code Mode charter form (hunters', builders', chats', with a catalogue) was skipped to the task line; plain and banner briefs still read as before");
});
