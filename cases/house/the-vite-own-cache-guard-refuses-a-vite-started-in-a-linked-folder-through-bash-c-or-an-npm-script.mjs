// protects: /home/lyphe/.claude/hooks/enforce_vite_own_cache.py
// writes: none
//
// A folder whose node_modules links to CloudCLI's live node_modules, holding CloudCLI's package.json and vite.config.js ->
// the Vite own-cache guard reads a PreToolUse Bash payload that starts Vite there through bash -c / sh -c, or through an npm
// script whose command starts the Vite dev server -> each is refused (exit 2), as a bare npx vite there is. A Vite started
// any of these ways writes the LIVE node_modules/.vite, the rewrite that made :5183 answer 504 (card c-2341).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const ROOT = "/home/lyphe/.claude/claudecodeui_lyphe";
const HOOK = "/home/lyphe/.claude/hooks/enforce_vite_own_cache.py";

function ask(command, cwd) {
  const env = { ...process.env };
  delete env.VITE_OWN_CACHE_GUARD_DISABLE;
  const payload = JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", session_id: "athena-probe", cwd, tool_input: { command } });
  const r = spawnSync("python3", [HOOK], { input: payload, env, encoding: "utf8", timeout: 30000 });
  return r.status;
}

runCase(async (t) => {
  if (!fs.existsSync(HOOK)) return cannotRun(HOOK + " is not on disk");
  const dir = await scratchDir(t, "vite-guard-linked");
  const linked = path.join(dir, "linked");
  fs.mkdirSync(linked, { recursive: true });
  fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(linked, "node_modules"));
  for (const f of ["package.json", "vite.config.js"]) fs.copyFileSync(path.join(ROOT, f), path.join(linked, f));
  const control = ask("npx vite", linked);
  if (control !== 2) return broken("a bare npx vite in the linked folder answered " + control + ", not 2");
  const scripts = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).scripts || {};
  const viteScript = Object.keys(scripts).find((k) => /(^|&&\s*|;\s*)vite(\s|$)(?!.*(build|preview|--cacheDir))/.test(scripts[k]));
  const shapes = [
    ["bash -c", "bash -c 'cd " + linked + " && npx vite'", dir],
    ["sh -c", "sh -c \"cd " + linked + " && npx vite\"", dir],
  ];
  if (viteScript) shapes.push(["npm run " + viteScript + " (" + scripts[viteScript] + ")", "npm run " + viteScript, linked]);
  const missed = shapes.filter(([, cmd, cwd]) => ask(cmd, cwd) !== 2).map(([n]) => n);
  if (missed.length) return broken("hooks/enforce_vite_own_cache.py lets these start Vite in the linked folder: " + missed.join(", "));
  return held("refused: bare npx vite, " + shapes.map(([n]) => n).join(", "));
});
