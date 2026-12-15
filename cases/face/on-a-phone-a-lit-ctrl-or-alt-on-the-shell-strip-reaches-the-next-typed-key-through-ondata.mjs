// protects: src/modules/shell/TerminalShortcutsPanel.tsx, src/modules/shell/hooks/useShellTerminal.ts, src/modules/shell/Shell.tsx, src/modules/shell/hooks/useShellRuntime.ts
// writes: none
//
// Card b-153-c-2622: a lit CTRL or ALT on the shell's shortcut strip must reach the next key the user types. The modifier
// may not live in the strip's own useState (xterm's onData can neither read nor clear it there); the strip takes it as a
// prop, every <TerminalShortcutsPanel> mount in Shell.tsx hands it one, and the onData callback in useShellTerminal.ts reads
// it before it sends. Read from the source with comments stripped; SHELL_SRC_DIR reads another copy of src/modules/shell.
// Nothing is run or written.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const SHELL = process.env.SHELL_SRC_DIR || path.join(REPO, "src/modules/shell");
const PANEL = path.join(SHELL, "TerminalShortcutsPanel.tsx");
const HOOK = path.join(SHELL, "hooks/useShellTerminal.ts");
const SHELL_TSX = path.join(SHELL, "Shell.tsx");
// A name that speaks of the modifier: ctrl…, …Ctrl…, alt…, …Alt…, modifier…
const MOD = /[Cc]trl|CTRL|\b[Aa]lt[A-Z]|[a-z]Alt[A-Z]|\bALT\b|[Mm]odif/;
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const read = (f) => strip(fs.readFileSync(f, "utf8"));
function balanced(code, open) {
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    if (code[i] === "(") depth++;
    else if (code[i] === ")" && --depth === 0) return code.slice(open, i + 1);
  }
  return code.slice(open);
}

runCase(async () => {
  for (const f of [PANEL, HOOK, SHELL_TSX]) if (!fs.existsSync(f)) return broken(path.relative(SHELL, f) + ": the file is gone");
  const wrong = [];
  const panel = read(PANEL);
  const local = [...panel.matchAll(/const\s*\[\s*(\w+)\s*,\s*\w+\s*\]\s*=\s*useState\b/g)].map((m) => m[1]).filter((n) => MOD.test(n));
  if (local.length) wrong.push("TerminalShortcutsPanel.tsx holds " + local.join(", ") + " in its own useState");
  const sigAt = panel.search(/function\s+TerminalShortcutsPanel\s*\(/);
  const sig = sigAt < 0 ? "" : balanced(panel, panel.indexOf("(", sigAt));
  if (!MOD.test(sig)) wrong.push("TerminalShortcutsPanel.tsx takes no modifier prop");
  const shell = read(SHELL_TSX);
  const mounts = [...shell.matchAll(/<TerminalShortcutsPanel\b[\s\S]*?\/>/g)].map((m) => m[0]);
  if (!mounts.length) wrong.push("Shell.tsx mounts no TerminalShortcutsPanel");
  const bare = mounts.filter((m) => ![...m.matchAll(/(\w+)\s*=/g)].some((a) => MOD.test(a[1])));
  if (bare.length) wrong.push("Shell.tsx hands " + bare.length + " of " + mounts.length + " TerminalShortcutsPanel mounts no modifier");
  const hook = read(HOOK);
  const at = hook.search(/\.onData\s*\(/);
  if (at < 0) wrong.push("useShellTerminal.ts subscribes no onData");
  else if (!MOD.test(balanced(hook, hook.indexOf("(", at)))) wrong.push("useShellTerminal.ts's onData sends typed data without reading the modifier");
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held("the strip holds no CTRL/ALT in its own useState and takes the modifier as a prop, each of Shell.tsx's " + mounts.length + " TerminalShortcutsPanel mounts hands it one, and useShellTerminal.ts's onData reads it before it sends");
});
