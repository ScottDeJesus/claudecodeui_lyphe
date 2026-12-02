// The nine .verify probes the c-1551 diagnosis names (probe-arc-nest, probe-arc-strip-return, probe-dispatch-card-version-word, probe-card-fold, probe-deck-height, probe-dispatch-arc-word, probe-dispatch-resume-3am, probe-planner-card, probe-planner-resume) and every other .verify script are read -> none outside lib/workspace-entry.mjs asserts "the workspace draws a Runner tab" or counts IN_FLIGHT_FACE after a HOME_CHAT_PRESS press, and each of the nine imports openInFlight from ./lib/workspace-entry.mjs and calls it.
//
// protects: .verify, .verify/lib/workspace-entry.mjs, .verify/probe-arc-nest.mjs, .verify/probe-arc-strip-return.mjs, .verify/probe-dispatch-card-version-word.mjs, .verify/probe-card-fold.mjs, .verify/probe-deck-height.mjs, .verify/probe-dispatch-arc-word.mjs, .verify/probe-dispatch-resume-3am.mjs, .verify/probe-planner-card.mjs, .verify/probe-planner-resume.mjs
// writes: none
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import fs from "node:fs";
import path from "node:path";

const VERIFY = "/home/lyphe/.claude/claudecodeui_lyphe/.verify";
const ENTRY = "lib/workspace-entry.mjs";
// The probes whose private entry pressed a home chat and then counted the In flight tab in the chat workspace (c-1551).
const NAMED = [
  "probe-arc-nest.mjs",
  "probe-arc-strip-return.mjs",
  "probe-dispatch-card-version-word.mjs",
  "probe-card-fold.mjs",
  "probe-deck-height.mjs",
  "probe-dispatch-arc-word.mjs",
  "probe-dispatch-resume-3am.mjs",
  "probe-planner-card.mjs",
  "probe-planner-resume.mjs",
];
const SKIP_DIRS = new Set(["node_modules", "artifacts", "shots", ".git"]);
const SCRIPT = /\.(mjs|cjs|js|ts)$/;
const OLD_WORDS = "the workspace draws a Runner tab";
// Import and re-export statements name HOME_CHAT_PRESS without pressing it: they are cut before the order is read.
const IMPORTS = /^\s*(?:import|export)\s*\{[^}]*\}\s*from\s*['"][^'"]+['"];?/gm;
const PRESS = /\bHOME_CHAT_PRESS\b/;
const COUNT = /locator\(\s*IN_FLIGHT_FACE\s*\)/;
const IMPORTS_ENTRY = /import\s*\{[^}]*\bopenInFlight\b[^}]*\}\s*from\s*['"]\.\/lib\/workspace-entry\.mjs['"]/;
const CALLS_ENTRY = /\bopenInFlight\s*\(/;
const ENTERS = /\b(?:openInFlight|openTab)\s*\(/;

function scripts(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) scripts(path.join(dir, e.name), out); }
    else if (e.isFile() && SCRIPT.test(e.name)) out.push(path.join(dir, e.name));
  }
  return out;
}

/**
 * The old entry's marks in a script: W the old assertion; C a press of a home chat and a read of the In flight tab in a
 * file that never enters through openInFlight (or the kit's openTab), so the tab it reads is the chat workspace's.
 */
function oldEntry(text) {
  let marks = "";
  if (text.includes(OLD_WORDS)) marks += "W";
  const code = text.replace(IMPORTS, "");
  // A helper is often defined above its caller, so the press and the count are read in one file in any order.
  if (PRESS.test(code) && COUNT.test(code) && !ENTERS.test(code)) marks += "C";
  return marks;
}

const stem = (rel) => rel.replace(/^probe-/, "").replace(/\.mjs$/, "");

runCase(async () => {
  if (!fs.existsSync(VERIFY)) return cannotRun(".verify is not on this box");
  const named = [];
  for (const n of NAMED) {
    const file = path.join(VERIFY, n);
    if (!fs.existsSync(file)) { named.push(stem(n) + " gone"); continue; }
    const text = fs.readFileSync(file, "utf8");
    let marks = oldEntry(text);
    if (!IMPORTS_ENTRY.test(text) || !CALLS_ENTRY.test(text.replace(IMPORTS, ""))) marks += "E";
    if (marks) named.push(stem(n) + " " + marks);
  }
  const files = scripts(VERIFY, []);
  const others = [];
  for (const f of files) {
    const rel = path.relative(VERIFY, f);
    if (rel === ENTRY || NAMED.includes(rel)) continue;
    const marks = oldEntry(fs.readFileSync(f, "utf8"));
    if (marks) others.push(rel + " " + marks);
  }
  const all = named.length + others.length;
  if (all) {
    // The kit cuts the verdict line near 400 characters: the named probes come first and whole, the full list goes to stderr.
    console.error("old Runner-tab entry:\n" + [...named.map((p) => "probe-" + p), ...others].join("\n"));
    const parts = [];
    if (named.length) parts.push(".verify/probe-{" + named.join(", ") + "}");
    if (others.length) parts.push("+" + others.length + " more: " + others.map((p) => p.replace(/^probe-/, "").replace(/\.mjs/, "")).join(", "));
    return broken(all + " probe(s) keep the old Runner-tab entry (W old words, C tab read after a home chat press, E no openInFlight): " + parts.join("; "));
  }
  return held("all " + NAMED.length + " named probes enter the Runner tab through openInFlight, and none of " + files.length + " .verify scripts counts the In flight tab after a home chat press or asserts the old words");
});
