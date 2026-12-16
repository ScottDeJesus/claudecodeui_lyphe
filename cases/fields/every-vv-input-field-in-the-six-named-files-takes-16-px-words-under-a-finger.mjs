// protects: src/shared/ui/Input.tsx, src/shared/ui/TextArea.tsx, src/modules/mcp/McpServerFormModal.tsx, src/modules/notes/NoteForm.tsx, src/modules/dispatcher/LockAnswer.tsx, src/modules/kanban/card-drawer/DrawerBody.tsx
// writes: none
//
// EVERY TEXT FIELD THE DIAGNOSIS NAMES TAKES 16 PX WORDS UNDER A FINGER (card c-2750). iOS Safari zooms the page when it focuses a field whose
// words are under 16 px. The six files are read from disk; in each, every class string that carries the vv-input class (a className="..." or a
// cn('...') or a template literal, comments skipped) is held to: it names finger:text-base (Input.tsx's also finger:h-11, the 44 px press) and it
// keeps its desk type size (text-sm, or text-xs in the card drawer) and Input.tsx its h-9. Input.tsx and TextArea.tsx must each hold one such
// string; another file that moved to the shared field and holds none is fine. The BROKEN line names each place that fails. Nothing is run,
// nothing is written; no model call.

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { runCase, held, broken, cannotRun } from "../lib/case.mjs";

const FILES = [
  ["src/shared/ui/Input.tsx", true],
  ["src/shared/ui/TextArea.tsx", true],
  ["src/modules/mcp/McpServerFormModal.tsx", false],
  ["src/modules/notes/NoteForm.tsx", false],
  ["src/modules/dispatcher/LockAnswer.tsx", false],
  ["src/modules/kanban/card-drawer/DrawerBody.tsx", false],
];
const TOKEN = (name) => new RegExp("(^|\\s)" + name.replace(/[:]/g, "\\:") + "(\\s|$)");
const QUOTES = "\"'`";

// every class string that carries vv-input: [line, string]. A string is the text between the nearest quote marks around the class,
// and counts only when a className= or cn( stands just before it, which leaves comments out.
function fieldStrings(src) {
  const found = [];
  const at = /vv-input/g;
  let m;
  while ((m = at.exec(src))) {
    if (src.slice(m.index + 8, m.index + 10) === "--") continue;
    let a = m.index; while (a > 0 && !QUOTES.includes(src[a - 1])) a--;
    const q = src[a - 1];
    let b = m.index; while (b < src.length && src[b] !== q) b++;
    const text = src.slice(a, b);
    if (!TOKEN("vv-input").test(text)) continue;
    if (!/(className=\{?\s*|cn\(\s*)$/.test(src.slice(Math.max(0, a - 40), a - 1))) continue;
    if (found.some((f) => f.start === a)) continue;
    found.push({ start: a, line: src.slice(0, a).split("\n").length, text });
  }
  return found;
}

runCase(async () => {
  const wrong = [];
  let total = 0;
  for (const [file, must] of FILES) {
    let src;
    try { src = fs.readFileSync(fileURLToPath(new URL("../../" + file, import.meta.url)), "utf8"); } catch (e) { return cannotRun("cannot read " + file + ": " + e.message); }
    const fields = fieldStrings(src);
    if (!fields.length) { if (must) return cannotRun(file + ": no class string with vv-input was found"); continue; }
    const name = file.split("/").pop();
    const missing = { "finger:text-base": [], "finger:h-11": [], "desk text-sm/text-xs": [], "desk h-9": [] };
    for (const f of fields) {
      if (!TOKEN("finger:text-base").test(f.text)) missing["finger:text-base"].push(f.line);
      if (name === "Input.tsx" && !TOKEN("finger:h-11").test(f.text)) missing["finger:h-11"].push(f.line);
      if (!TOKEN("text-(sm|xs)").test(f.text)) missing["desk text-sm/text-xs"].push(f.line);
      if (name === "Input.tsx" && !TOKEN("h-9").test(f.text)) missing["desk h-9"].push(f.line);
    }
    total += fields.length;
    for (const [what, lines] of Object.entries(missing)) if (lines.length) wrong.push(name + " L" + lines.join("/") + " lacks " + what);
  }
  if (wrong.length) return broken(wrong.length + " gaps: " + wrong.join("; "));
  return held("all " + total + " vv-input class strings in the six files name finger:text-base (Input also finger:h-11) and keep their desk size");
});