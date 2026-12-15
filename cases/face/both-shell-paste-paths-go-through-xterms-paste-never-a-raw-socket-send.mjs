// protects: src/modules/shell/TerminalShortcutsPanel.tsx, src/modules/shell/hooks/useShellTerminal.ts
// writes: none
//
// Card b-153-c-2622: both clipboard paths into the shell go through xterm's terminal.paste(), which adds the bracketed-paste
// markers when the program asked for them and turns LF into CR, never a raw socket send of the clipboard text. Each
// navigator.clipboard.readText() in either file must lead to .paste( with no sendSocketMessage/sendInput/.send before its
// catch; the strip's Paste button must reach such a read (its own or one in a shell module it imports); the Ctrl/Cmd+V
// branch of attachCustomKeyEventHandler, while it exists, sends nothing raw. Read from the source with comments stripped;
// SHELL_SRC_DIR reads another copy of src/modules/shell. Nothing is run or written.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const SHELL = process.env.SHELL_SRC_DIR || path.join(REPO, "src/modules/shell");
const PANEL = path.join(SHELL, "TerminalShortcutsPanel.tsx");
const HOOK = path.join(SHELL, "hooks/useShellTerminal.ts");
const READ_AT = /clipboard\s*\??\.\s*readText\s*\(\s*\)/g;
const RAW = /sendSocketMessage\s*\(|sendInput\s*\(|\.send\s*\(/;
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const read = (f) => strip(fs.readFileSync(f, "utf8"));
const slices = (code) => [...code.matchAll(READ_AT)].map((m) => {
  const rest = code.slice(m.index);
  const c = rest.search(/\bcatch\b/);
  return rest.slice(0, c < 0 ? 600 : c);
});
const good = (s) => /\.paste\s*\(/.test(s) && !RAW.test(s);
function imports(file, code) {
  const out = [];
  for (const m of code.matchAll(/from\s*['"]([^'"]+)['"]/g)) {
    let base = null;
    if (m[1].startsWith("@/modules/shell/")) base = path.join(SHELL, m[1].slice("@/modules/shell/".length));
    else if (m[1].startsWith(".")) base = path.resolve(path.dirname(file), m[1]);
    if (!base) continue;
    const hit = ["", ".ts", ".tsx", "/index.ts"].map((e) => base + e).find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
    if (hit) out.push(hit);
  }
  return out;
}

runCase(async () => {
  for (const f of [PANEL, HOOK]) if (!fs.existsSync(f)) return broken(path.relative(SHELL, f) + ": the file is gone");
  const wrong = [];
  const panel = read(PANEL);
  const hook = read(HOOK);
  const ps = slices(panel);
  if (ps.some((s) => !good(s))) wrong.push("TerminalShortcutsPanel.tsx's Paste sends the clipboard text raw, not through terminal.paste");
  else if (!ps.length && !imports(PANEL, panel).some((d) => { const s = slices(read(d)); return s.length && s.every(good); })) wrong.push("TerminalShortcutsPanel.tsx's Paste reaches no clipboard read through terminal.paste");
  if (slices(hook).some((s) => !good(s))) wrong.push("useShellTerminal.ts's Ctrl/Cmd+V sends the clipboard text raw, not through terminal.paste");
  const v = hook.search(/===\s*['"]v['"]/);
  if (v >= 0) {
    const rest = hook.slice(v);
    const end = rest.search(/return\s+false/);
    if (RAW.test(rest.slice(0, end < 0 ? 800 : end))) wrong.push("useShellTerminal.ts's Ctrl/Cmd+V branch sends to the socket");
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held("the strip's Paste and the terminal's Ctrl/Cmd+V each hand the clipboard text to terminal.paste and neither sends it raw over the socket");
});
