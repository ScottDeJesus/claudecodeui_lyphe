// protects: src/shared/utils.ts
// writes: none
// Promise: roadmapTextBreak answers 'text' for the length or NUL fence (one-line field or not) and 'line' only
// when a line break in a one-line field is what failed, so BlockDialog and ItemDialog draw the right fence sentence.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { runCase, held, broken, CannotRun } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = "src/shared/utils.ts";
const NUL = String.fromCharCode(0);
const LS = String.fromCharCode(0x2028);

// Lift one top-level declaration out of the file by its name: a function runs to its closing `}` line,
// a const to the first line ending `;`. utils.ts imports the browser app's kit at top level, so the
// three declarations the fence uses are transpiled alone, with the repo's own typescript.
function lift(src, name) {
  const lines = src.split("\n");
  const head = new RegExp("^(export )?(function|const) " + name + "[^A-Za-z0-9_]");
  const at = lines.findIndex((l) => head.test(l));
  if (at < 0) throw new CannotRun(`${FILE} declares no ${name}`);
  const isFn = /^(export )?function /.test(lines[at]) || /=>[ ]*[{][ ]*$/.test(lines[at]);
  for (let i = at; i < lines.length; i++) {
    if (isFn ? lines[i] === "}" || lines[i] === "};" : /;[ ]*$/.test(lines[i])) return lines.slice(at, i + 1).join("\n");
  }
  throw new CannotRun(`${FILE}: the end of ${name} was not found`);
}

async function loadFence() {
  const src = fs.readFileSync(path.join(REPO, FILE), "utf8");
  const body = ["characterCount", "ROADMAP_LINE_BREAK", "roadmapTextBreak"].map((n) => lift(src, n)).join("\n\n");
  let ts;
  try { ts = createRequire(path.join(REPO, "package.json"))("typescript"); }
  catch (e) { throw new CannotRun(`the repo's typescript would not load — ${e.message}`); }
  const js = ts.transpileModule(body, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText + "\nexport const __fence = roadmapTextBreak;\n";
  const mod = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"))
    .catch((e) => { throw new CannotRun(`the lifted fence would not load — ${e.message}`); });
  if (typeof mod.__fence !== "function") throw new CannotRun(`${FILE} roadmapTextBreak is not a function`);
  return mod.__fence;
}

const WANT = [
  ["one-line title with a NUL", "Fix" + NUL + " the pump", 200, true, "text"],
  ["one-line reason over max code points", "abcdef", 3, true, "text"],
  ["one-line with a NUL and a line break", "a" + NUL + "\nb", 200, true, "text"],
  ["one-line with a line break", "first\nsecond", 200, true, "line"],
  ["one-line with U+2028", "first" + LS + "second", 200, true, "line"],
  ["many-line goal with a NUL", "goal" + NUL, 200, false, "text"],
  ["many-line goal over max", "abcdef", 3, false, "text"],
  ["many-line goal with a line break", "a\nb", 200, false, null],
  ["one-line clean, exactly max emoji code points", "😀😀😀", 3, true, null],
];

await runCase(async () => {
  const fence = await loadFence();
  const wrong = [];
  for (const [what, text, max, oneLine, want] of WANT) {
    const got = fence(text, max, oneLine);
    if (got !== want) wrong.push(`${what} -> ${JSON.stringify(got)} (want ${JSON.stringify(want)})`);
  }
  if (wrong.length) return broken(`${FILE} roadmapTextBreak: ${wrong.join("; ")}`);
  return held(`${FILE} roadmapTextBreak: ${WANT.length} texts name their own fence, e.g. a one-line NUL -> 'text', a one-line line break -> 'line'`);
});