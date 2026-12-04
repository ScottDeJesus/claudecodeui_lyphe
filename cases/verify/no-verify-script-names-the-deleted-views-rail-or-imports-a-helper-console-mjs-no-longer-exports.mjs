// The dev app draws no nav[aria-label=Views] since card c-1803 and .verify/lib/console.mjs exports no railButton since card c-1885 -> every .mjs under .verify (shots included) and the 23 places the diagnosis names are read and console.mjs is imported -> no script selects nav[aria-label=Views] or calls railButton outside comments, none imports a name console.mjs does not export, and console.mjs, layout-nav, node-card and notes-autosave-kit say 'views rail' nowhere, so no probe dies on load or waits for a nav no page draws.
//
// protects: .verify, src, .verify/chat-attachment-refusal.mjs, .verify/companion-card-live.mjs, .verify/companion-lands-page.mjs, .verify/kaylee-workspace-check-open.mjs, .verify/mic-recorder-move.mjs, .verify/page-anchors-live.mjs, .verify/probe-house-views-no-project.mjs, .verify/probe-rail-helpers.mjs, .verify/probe-runner-landing.mjs, .verify/probe-runner-landing-twice.mjs, .verify/shots/port-1.37.8/copypath.mjs, .verify/shots/port-1.37.8/download.mjs, .verify/swap-live.mjs, .verify/vocabulary-rename-focus.mjs, .verify/lib/console.mjs, .verify/code-mode-card-scaffold-shots.mjs, .verify/kaylee-panel-move-mouse-on-touch.mjs, .verify/station-inside-cloudcli.mjs, .verify/station-theme-shots.mjs, .verify/ws-context-identity-replay.mjs, .verify/lib/layout-nav.mjs, .verify/lib/node-card.mjs, .verify/lib/notes-autosave-kit.mjs
// writes: none
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const APP = "/home/lyphe/.claude/claudecodeui_lyphe";
const VERIFY = path.join(APP, ".verify");
const SRC = path.join(APP, "src");
const CONSOLE = path.join(VERIFY, "lib/console.mjs");
// Every place the card's diagnosis names (WHERE and ALSO), relative to .verify.
const PLACES = ["chat-attachment-refusal.mjs","companion-card-live.mjs","companion-lands-page.mjs","kaylee-workspace-check-open.mjs","mic-recorder-move.mjs","page-anchors-live.mjs","probe-house-views-no-project.mjs","probe-rail-helpers.mjs","probe-runner-landing.mjs","probe-runner-landing-twice.mjs","shots/port-1.37.8/copypath.mjs","shots/port-1.37.8/download.mjs","swap-live.mjs","vocabulary-rename-focus.mjs","lib/console.mjs","code-mode-card-scaffold-shots.mjs","kaylee-panel-move-mouse-on-touch.mjs","station-inside-cloudcli.mjs","station-theme-shots.mjs","ws-context-identity-replay.mjs","lib/layout-nav.mjs","lib/node-card.mjs","lib/notes-autosave-kit.mjs"];
// The lib files whose words (comments and error text alike) must not describe the deleted rail.
const WORDED = ["lib/console.mjs", "lib/layout-nav.mjs", "lib/node-card.mjs", "lib/notes-autosave-kit.mjs"];
const VIEWS_NAV = /aria-label\s*=\s*\\?["'`]Views\\?["'`]/;
const RAIL_HELPER = /\brailButton\b/;
const RAIL_WORDS = /views[\s-]+rail/i;
const NAMED_IMPORT = /import\s*\{([^}]*)\}\s*from\s*(['"`])([^'"`]+)\2/g;
const SRC_FILE = /\.(tsx?|jsx?|mjs)$/;

/** The text with its comment lines dropped, so a note about the removed rail is not a selector. */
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

function walk(dir, test, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (e.name !== "node_modules" && !e.name.startsWith(".")) walk(path.join(dir, e.name), test, out); }
    else if (e.isFile() && test.test(e.name)) out.push(path.join(dir, e.name));
  }
  return out;
}

runCase(async () => {
  if (!fs.existsSync(VERIFY)) return cannotRun(".verify is not on this box");
  if (!fs.existsSync(CONSOLE)) return cannotRun(".verify/lib/console.mjs is gone: the kit this promise judges against is not here");
  const drawn = walk(SRC, SRC_FILE, []).filter((f) => VIEWS_NAV.test(codeOf(fs.readFileSync(f, "utf8"))));
  if (drawn.length) return cannotRun("src draws a Views nav again (" + drawn.slice(0, 3).map((f) => path.relative(APP, f)).join(", ") + "): the promise's premise is gone");
  let exported;
  try { exported = new Set(Object.keys(await import(pathToFileURL(CONSOLE).href))); }
  catch (e) { return cannotRun("lib/console.mjs would not load — " + String(e?.message ?? e).split("\n")[0]); }
  const scanned = new Set([...walk(VERIFY, /\.mjs$/, []).map((f) => path.relative(VERIFY, f)), ...PLACES]);
  const fails = new Map();
  const add = (rel, why) => { if (!fails.has(rel)) fails.set(rel, []); fails.get(rel).push(why); };
  let standing = 0, removed = 0, read = 0;
  for (const rel of scanned) {
    const file = path.join(VERIFY, rel);
    if (!fs.existsSync(file)) { if (PLACES.includes(rel)) removed++; continue; }
    if (PLACES.includes(rel)) standing++;
    read++;
    const text = fs.readFileSync(file, "utf8");
    const code = codeOf(text);
    if (VIEWS_NAV.test(code)) add(rel, "selects nav[aria-label=Views]");
    if (RAIL_HELPER.test(code)) add(rel, "names railButton");
    for (const m of code.matchAll(NAMED_IMPORT)) {
      if (path.resolve(path.dirname(file), m[3]) !== CONSOLE) continue;
      for (const raw of m[1].split(",")) {
        const nm = raw.replace(/^\s*type\s+/, "").split(/\s+as\s+/)[0].trim();
        if (nm && !exported.has(nm)) add(rel, "imports " + nm + ", which lib/console.mjs does not export");
      }
    }
    if (WORDED.includes(rel) && RAIL_WORDS.test(text)) add(rel, "still says 'views rail'");
  }
  if (fails.size) {
    // Each file's reasons go to stderr whole; the verdict line (cut near 400 characters by the kit) names every failing
    // place exactly, as the list of failers or as its complement among the 23 named places, whichever is shorter.
    for (const [rel, whys] of fails) console.error(".verify/" + rel + ": " + [...new Set(whys)].join(", "));
    const stem = (r) => r.replace(/\.mjs$/, "").replace(/^shots\/port-1\.37\.8\//, "shots/");
    const failing = PLACES.filter((r) => fails.has(r));
    const clean = PLACES.filter((r) => !fails.has(r));
    const beyond = [...fails.keys()].filter((r) => !PLACES.includes(r));
    const asFailers = failing.length + " of the " + PLACES.length + " named places lean on the deleted views rail: " + failing.map(stem).join(", ");
    const asComplement = "every named place leans on the deleted views rail but " + clean.length + (clean.length ? " (" + clean.map(stem).join(", ") + ")" : "") + " — " + failing.length + " of " + PLACES.length;
    let line = failing.length ? (asFailers.length <= asComplement.length ? asFailers : asComplement) : "no named place fails";
    if (beyond.length) line += "; beyond them " + beyond.length + ": " + beyond.map(stem).join(", ");
    return broken(line + " (reasons on stderr)");
  }
  return held("of the " + PLACES.length + " named places " + standing + " stand and " + removed + " were removed; none of " + read + " .verify scripts selects the Views nav or names railButton, every console.mjs import resolves to an export, and the four lib files say 'views rail' nowhere");
});
