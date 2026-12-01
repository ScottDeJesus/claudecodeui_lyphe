// The dev app has drawn no chat-gutter widget column since b3ea6b9a6, and src holds none of its parts (gutter-widget, chat-gutter-grid, src/modules/chat-gutters files, runner-widget rows, a data-widget home) -> every .verify script at any depth outside before-snapshots is read -> no non-comment line names a part src no longer draws, so no probe or helper (lib/roadmap-page.mjs's hideSidebar, lib/followups-kit.mjs's BEFORE files, a subfolder probe) still waits on, serves or counts the removed column.
//
// protects: .verify, src, .verify/lib/roadmap-page.mjs, .verify/probe-roadmap-tree-zoom.mjs, .verify/probe-arc-run-merge.mjs, .verify/lib/followups-kit.mjs, .verify/planning-dial-press/press.mjs, .verify/upstream-1376-scheduled-loadmore.mjs, .verify/chat-floats-panel.mjs
// writes: none
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import fs from "node:fs";
import path from "node:path";

const APP = "/home/lyphe/.claude/claudecodeui_lyphe";
const VERIFY = path.join(APP, ".verify");
const SRC = path.join(APP, "src");
// The removed column's parts. Each is judged only while src holds none of it: a part src draws again is no longer stale.
const PARTS = [
  { name: "gutter-widget", re: /gutter-widget/ },
  { name: "chat-gutter-grid", re: /chat-gutter-grid/ },
  { name: "src/modules/chat-gutters", re: /modules\/chat-gutters/ },
  { name: "runner-widget", re: /runner-widget/ },
  { name: "a data-widget home", re: /data-widget(?![-\w])/ },
];
const SCRIPT = /\.(mjs|cjs|js|ts|sh|py)$/;
const SRC_FILE = /\.(tsx?|jsx?|mjs|css)$/;
const SKIP = (name) => ["node_modules", "artifacts", "shots", ".git", "src"].includes(name) || name.startsWith("before");

function walk(dir, keep, skip, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!skip(e.name)) walk(path.join(dir, e.name), keep, skip, out); }
    else if (e.isFile() && keep.test(e.name)) out.push(path.join(dir, e.name));
  }
  return out;
}

/** The text with its comment lines dropped, so a note about the removed column is not a reach into it. */
function codeOf(text) {
  const out = [];
  let inBlock = false;
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (inBlock) { if (t.includes("*/")) inBlock = false; continue; }
    if (t.startsWith("/*")) { if (!t.includes("*/")) inBlock = true; continue; }
    if (t.startsWith("//") || t.startsWith("*") || t.startsWith("#")) continue;
    out.push(line.replace(/\s\/\/\s.*$/, ""));
  }
  return out.join("\n");
}

runCase(async () => {
  if (!fs.existsSync(VERIFY) || !fs.existsSync(SRC)) return cannotRun(".verify or src is not on this box");
  const srcText = walk(SRC, SRC_FILE, (n) => n === "node_modules", []).map((f) => fs.readFileSync(f, "utf8")).join("\n");
  const gone = PARTS.filter((p) => !p.re.test(srcText));
  if (!gone.length) return cannotRun("src draws every part of the gutter column again: the promise's premise is gone");
  const files = walk(VERIFY, SCRIPT, SKIP, []);
  const hits = [];
  for (const f of files) {
    const code = codeOf(fs.readFileSync(f, "utf8"));
    const names = gone.filter((p) => p.re.test(code)).map((p) => p.name);
    if (names.length) hits.push(".verify/" + path.relative(VERIFY, f) + " (" + names.join(", ") + ")");
  }
  if (hits.length) return broken(hits.length + " .verify script(s) still reach a gutter part src no longer draws: " + hits.join("; "));
  return held("none of " + files.length + " .verify scripts names a gutter part src no longer draws (" + gone.map((p) => p.name).join(", ") + ")");
});
