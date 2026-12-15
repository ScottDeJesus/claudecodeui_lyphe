// At work names an unnamed Code Mode agent by its own task line, never by the tools preamble, and two such agents get two names.
//
// protects: src/modules/at-work/hooks/useAtWorkRoster.ts, server/modules/dispatch-souls/soul-launch.transport.ts, /home/lyphe/.claude/hooks/plan_runner/code_mode/words.py
// writes: none
//
// No model call. The charters come from the real words.py; the launch directories are scratch folders the case removes.

// The lane's snapshot of two scratch hunter launches is what At work reads; the roster's \`const title = …;\` statement (the one
// that names a soul no board, plan or scout names) is cut out of the hook's source and run in node's vm with \`known\` unset.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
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

const ROSTER = ROOT + "/src/modules/at-work/hooks/useAtWorkRoster.ts";
const ONE = { task: "Iris: hunt ui — CloudCLI", agent: "iris", must: ["Iris", "CloudCLI"] };
const TWO = { task: "Sherlock: hunt data — Restorly connector", agent: "sherlock", must: ["Sherlock", "Restorly"] };

runCase(async (t: any) => {
  const made = charters();
  if (!made.ok) return cannotRun(made.why);
  let transport: any;
  let service: any;
  try {
    transport = await import(TRANSPORT);
    service = await import(SERVICE);
  } catch (error) { return cannotRun("the lane's transport or service does not load: " + firstLine(error)); }
  const source = fs.readFileSync(ROSTER, "utf8");
  const souls = source.indexOf("THE SOULS");
  const found = souls < 0 ? null : source.slice(souls).match(/const title = ([\s\S]*?);\n\s*const role\b/);
  if (!found) return cannotRun(ROSTER + " has no 'const title = …;' statement before 'const role' under its THE SOULS comment: the case must be taught where the roster names a soul");
  const root = await scratchDir(t, "roster-title");
  const titles: string[] = [];
  const wrong: string[] = [];
  let index = 0;
  for (const hunter of [ONE, TWO]) {
    index += 1;
    const dir = launchDir(root, "dispatch-" + hunter.agent + "-20261215-08000" + index + "-bbb" + index, made.ok.hunters + hunter.task + RULEBOOK, hunter.agent);
    const files = transport.readLaunchFiles(dir, path.basename(dir));
    const launch = service.classifyLaunch(files, Date.now() / 1000);
    if (!launch) return cannotRun("classifyLaunch dropped the scratch launch of " + hunter.agent);
    let title: any;
    try {
      title = vm.runInNewContext("(" + found[1] + ")", { known: undefined, launch, said: (word: string) => word, t: (_key: string, options: any) => (options && options.defaultValue) || _key });
    } catch (error) { return cannotRun("the roster's title statement would not run on its own — " + firstLine(error) + " (the case must be taught the new shape)"); }
    title = String(title);
    titles.push(title);
    if (title.includes(PREAMBLE) || title.includes("mcp__cm__")) wrong.push(hunter.agent + "'s seat is named \"" + title.slice(0, 60) + "\", the harness's tools preamble");
    else if (!hunter.must.every((word) => title.includes(word))) wrong.push(hunter.agent + "'s seat is named \"" + title.slice(0, 60) + "\", which does not carry its task \"" + hunter.task + "\"");
  }
  if (titles[0] === titles[1]) wrong.push("both hunters are named \"" + titles[0].slice(0, 60) + "\", the same name");
  if (wrong.length > 0) return broken("At work (src/modules/at-work/hooks/useAtWorkRoster.ts, fed by server/modules/dispatch-souls/soul-launch.transport.ts's brief line of /home/lyphe/.claude/hooks/plan_runner/code_mode/words.py's charter) names its unnamed agents wrongly — " + wrong.join("; "));
  return held("two unnamed Code Mode hunters were named \"" + titles[0] + "\" and \"" + titles[1] + "\"");
});
