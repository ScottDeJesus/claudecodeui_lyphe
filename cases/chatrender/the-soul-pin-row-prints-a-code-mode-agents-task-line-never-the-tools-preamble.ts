// The soul pin row prints a Code Mode agent's task line in its line and its tooltip, never the tools preamble.
//
// protects: src/modules/chat/transcript/SoulLaunchPinRow.tsx, server/modules/dispatch-souls/soul-launch.transport.ts, /home/lyphe/.claude/hooks/plan_runner/code_mode/words.py, src/modules/chat/transcript/SubagentCore.tsx, src/shared/hooks/useCoreMaterials.ts
// writes: none
//
// No model call. The charters come from the real words.py; the launch directories are scratch folders the case removes.

// The lane's snapshot of a scratch hunter launch is drawn by the real SoulLaunchPinRow (react-dom/server, under cloudcli-tsx with the
// app's tsconfig); the markup is read for the task and for the preamble, in the line and in the title="" tooltip.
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
// The row draws a SubagentCore, whose useCoreMaterials reads a client-only store with no server snapshot; the draw gives it one
// (patched on react's CJS exports before the first ESM import of react, which snapshots them) so the server render can reach the markup this case reads.
const DRAW = [
  "import fs from 'node:fs';",
  "import { createRequire } from 'node:module';",
  "const React: any = createRequire('" + ROOT + "/package.json')('react');",
  "React.useSyncExternalStore = (_subscribe: any, getSnapshot: any) => getSnapshot();",
  "const { createElement } = React;",
  "const { renderToStaticMarkup } = await import('react-dom/server');",
  "const { ToastProvider } = await import('" + ROOT + "/src/shared/context/ToastContext.tsx');",
  "const { SoulLaunchPinRow } = await import('" + ROOT + "/src/modules/chat/transcript/SoulLaunchPinRow.tsx');",
  "const launch = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));",
  "const row = createElement(SoulLaunchPinRow as any, { launch, modelLabel: null, onDismiss: () => {}, onOpen: () => {}, openLabel: 'Open' });",
  "process.stdout.write('MARKUP:' + renderToStaticMarkup(createElement(ToastProvider as any, null, row)));",
].join("\n");

runCase(async (t: any) => {
  const made = charters();
  if (!made.ok) return cannotRun(made.why);
  let transport: any;
  let service: any;
  try {
    transport = await import(TRANSPORT);
    service = await import(SERVICE);
  } catch (error) { return cannotRun("the lane's transport or service does not load: " + firstLine(error)); }
  const root = await scratchDir(t, "pin-row");
  const dir = launchDir(root, "dispatch-iris-20261215-080001-ccc1", made.ok.hunters + TASK + RULEBOOK, "iris");
  const launch = service.classifyLaunch(transport.readLaunchFiles(dir, path.basename(dir)), Date.now() / 1000);
  if (!launch) return cannotRun("classifyLaunch dropped the scratch launch");
  fs.writeFileSync(path.join(root, "launch.json"), JSON.stringify(launch));
  fs.writeFileSync(path.join(root, "draw.tsx"), DRAW);
  const ran = spawnSync("cloudcli-tsx", [path.join(root, "draw.tsx"), path.join(root, "launch.json")], { encoding: "utf8", timeout: 120000, cwd: ROOT, env: { ...process.env, TSX_TSCONFIG_PATH: ROOT + "/tsconfig.json" } });
  const out = String(ran.stdout);
  const at = out.indexOf("MARKUP:");
  if (ran.status !== 0 || at < 0) return cannotRun("the pin row would not render (exit " + ran.status + "): " + (String(ran.stderr).trim().split("\n").slice(-1)[0] || out.slice(0, 120)));
  const markup = out.slice(at + 7);
  const wrong: string[] = [];
  if (markup.includes(PREAMBLE) || markup.includes("mcp__cm__")) wrong.push("the markup carries the tools preamble ('" + PREAMBLE + "…')");
  if (!markup.includes("CloudCLI")) wrong.push("the markup carries no trace of the task \"" + TASK + "\"");
  if (wrong.length > 0) return broken("the pin row (src/modules/chat/transcript/SoulLaunchPinRow.tsx), fed the brief line of server/modules/dispatch-souls/soul-launch.transport.ts for a charter in /home/lyphe/.claude/hooks/plan_runner/code_mode/words.py, is wrong — " + wrong.join("; "));
  return held("the pin row drew the task and no preamble, in its line and its tooltip");
});
