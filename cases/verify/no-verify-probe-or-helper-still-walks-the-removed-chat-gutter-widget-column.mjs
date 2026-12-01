// The dev app has drawn no chat-gutter widget column since b3ea6b9a6 (src carries no gutter-widget or data-widget= home) -> every .verify/*.mjs and .verify/lib/*.mjs script and each of the 36 probes and helpers the card names is read -> none still selects gutter-widget or a [data-widget=...] home outside comments, and every one still standing imports only files that exist, so no probe reaches the removed column through lib/arc-gutter-walk.mjs or lib/roadmap-page.mjs or dies on a deleted helper.
//
// protects: .verify, src, .verify/lib/arc-gutter-walk.mjs, .verify/lib/roadmap-page.mjs, .verify/probe-side-widgets.mjs, .verify/athena-bell-live-mark.mjs, .verify/embed-fullscreen.mjs, .verify/gutter-fullscreen-live.mjs, .verify/hide-holds-board.mjs, .verify/master-controller-widget.mjs, .verify/planning-card-live.mjs, .verify/probe-accounts-widget.mjs, .verify/probe-arc-indicator.mjs, .verify/probe-arc-nest.mjs, .verify/probe-arc-run-merge.mjs, .verify/probe-arc-strip-return.mjs, .verify/probe-ask-drafts.mjs, .verify/probe-cache-share.mjs, .verify/probe-card-ask.mjs, .verify/probe-card-fold.mjs, .verify/probe-card-order.mjs, .verify/probe-deck-height.mjs, .verify/probe-dismiss-done.mjs, .verify/probe-dispatch-card-version-word.mjs, .verify/probe-epic-queue.mjs, .verify/probe-followups-widget.mjs, .verify/probe-gutter-stacking.mjs, .verify/probe-kind-tags.mjs, .verify/probe-restart-flicker.mjs, .verify/probe-status-flow-scroll.mjs, .verify/probe-subagent-gutter.mjs, .verify/probe-subagent-widget.mjs, .verify/pwa-notch-close-controls.mjs, .verify/phase-26.mjs, .verify/probe-rail-helpers.mjs, .verify/probe-roadmap-landing.mjs, .verify/probe-roadmap-tree-zoom.mjs, .verify/sortable-edge-hold-roadmap.mjs
// writes: none
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import fs from "node:fs";
import path from "node:path";

const APP = "/home/lyphe/.claude/claudecodeui_lyphe";
const VERIFY = path.join(APP, ".verify");
const SRC = path.join(APP, "src");
// Every place the card's diagnosis names (WHERE and ALSO), relative to .verify.
const PLACES = ["lib/arc-gutter-walk.mjs","lib/roadmap-page.mjs","probe-side-widgets.mjs","athena-bell-live-mark.mjs","embed-fullscreen.mjs","gutter-fullscreen-live.mjs","hide-holds-board.mjs","master-controller-widget.mjs","planning-card-live.mjs","probe-accounts-widget.mjs","probe-arc-indicator.mjs","probe-arc-nest.mjs","probe-arc-run-merge.mjs","probe-arc-strip-return.mjs","probe-ask-drafts.mjs","probe-cache-share.mjs","probe-card-ask.mjs","probe-card-fold.mjs","probe-card-order.mjs","probe-deck-height.mjs","probe-dismiss-done.mjs","probe-dispatch-card-version-word.mjs","probe-epic-queue.mjs","probe-followups-widget.mjs","probe-gutter-stacking.mjs","probe-kind-tags.mjs","probe-restart-flicker.mjs","probe-status-flow-scroll.mjs","probe-subagent-gutter.mjs","probe-subagent-widget.mjs","pwa-notch-close-controls.mjs","phase-26.mjs","probe-rail-helpers.mjs","probe-roadmap-landing.mjs","probe-roadmap-tree-zoom.mjs","sortable-edge-hold-roadmap.mjs"];
// The removed column's homes: the gutter widget's test id, and a data-widget attribute (data-widget-error is a live card, not a home).
const STALE = [
  { why: "selects gutter-widget", re: /gutter-widget/ },
  { why: "selects a data-widget home", re: /data-widget(?![-\w])/ },
];
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"`])(\.{1,2}\/[^'"`]+)\1/g;
const SRC_FILE = /\.(tsx?|jsx?|mjs)$/;

/** The text with its comment lines dropped, so a note about the removed column is not a selector. */
function codeOf(text) {
  const out = [];
  let inBlock = false;
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (inBlock) { if (t.includes("*/")) inBlock = false; continue; }
    if (t.startsWith("/*")) { if (!t.includes("*/")) inBlock = true; continue; }
    if (t.startsWith("//") || t.startsWith("*")) continue;
    out.push(line.replace(/\s\/\/\s.*$/, ""));
  }
  return out.join("\n");
}

function srcFiles(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (e.name !== "node_modules") srcFiles(path.join(dir, e.name), out); }
    else if (e.isFile() && SRC_FILE.test(e.name)) out.push(path.join(dir, e.name));
  }
  return out;
}

const mjsIn = (dir) => fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith(".mjs")) : [];

runCase(async () => {
  if (!fs.existsSync(VERIFY)) return cannotRun(".verify is not on this box");
  const drawn = srcFiles(SRC, []).filter((f) => STALE.some((s) => s.re.test(codeOf(fs.readFileSync(f, "utf8")))));
  if (drawn.length) return cannotRun("src draws a gutter-widget or data-widget home again (" + drawn.slice(0, 3).map((f) => path.relative(APP, f)).join(", ") + "): the promise's premise is gone");
  const scanned = new Set([...mjsIn(VERIFY), ...mjsIn(path.join(VERIFY, "lib")).map((n) => "lib/" + n), ...PLACES]);
  const fails = new Map();
  const add = (rel, why) => { if (!fails.has(rel)) fails.set(rel, []); fails.get(rel).push(why); };
  let standing = 0, removed = 0, read = 0;
  for (const rel of scanned) {
    const file = path.join(VERIFY, rel);
    if (!fs.existsSync(file)) { if (PLACES.includes(rel)) removed++; continue; }
    if (PLACES.includes(rel)) standing++;
    read++;
    const code = codeOf(fs.readFileSync(file, "utf8"));
    for (const s of STALE) if (s.re.test(code)) add(rel, s.why);
    if (!PLACES.includes(rel)) continue;
    for (const m of code.matchAll(IMPORT)) {
      const target = path.resolve(path.dirname(file), m[2]);
      if (!fs.existsSync(target)) add(rel, "imports missing " + path.relative(VERIFY, target));
    }
  }
  if (fails.size) {
    const named = [...fails].filter(([r]) => PLACES.includes(r));
    const others = [...fails].filter(([r]) => !PLACES.includes(r));
    const parts = named.map(([r, w]) => ".verify/" + r + " " + [...new Set(w)].join(", "));
    if (others.length) parts.push("beyond the named places: " + others.map(([r]) => ".verify/" + r).join(", "));
    return broken(fails.size + " .verify file(s) still walk the removed gutter column: " + parts.join("; "));
  }
  return held("of the " + PLACES.length + " named places " + standing + " stand and " + removed + " were removed; none of " + read + " .verify scripts selects gutter-widget or a data-widget home, and every import of the standing places resolves");
});
