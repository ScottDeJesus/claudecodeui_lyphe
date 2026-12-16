// protects: walk/app.mjs, walk/screens.toml
// writes: none
//
// CloudCLI's walk adapter opens the Git tab (card c-2761) the way it opens Files, through ONE palette routine: moves holds
// git-tab beside files-tab, every move a dictionary entry names is a key of moves, the command palette is opened (Control+k)
// in a single place rather than a cloned Git copy, and the Git move's ready wait is the Source control section (the Folder
// contents listing does not fit Git). Read from the files themselves; no browser, nothing written.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8");

runCase(async () => {
  let app;
  let screens;
  try {
    app = read("walk/app.mjs");
    screens = read("walk/screens.toml");
  } catch (e) {
    return cannotRun("a file could not be read: " + e.message);
  }
  const table = /export const moves\s*=\s*Object\.freeze\(\{([^}]*)\}\)/.exec(app);
  if (!table) return cannotRun("walk/app.mjs: the exported moves table could not be found");
  const keys = [...table[1].matchAll(/['"]([\w-]+)['"]\s*:/g)].map((m) => m[1]);
  const wrong = [];
  if (!keys.includes("files-tab")) wrong.push("walk/app.mjs moves lost files-tab");
  if (!keys.includes("git-tab")) wrong.push("walk/app.mjs moves has no git-tab move beside files-tab");
  const named = [...screens.matchAll(/^\s*move\s*=\s*"([^"]+)"/gm)].map((m) => m[1]);
  const orphan = named.filter((n) => !keys.includes(n));
  if (orphan.length) wrong.push("walk/screens.toml names moves walk/app.mjs does not hold: " + orphan.join(", "));
  const opens = [...app.matchAll(/keyboard\.press\(\s*['"]Control\+k['"]/gi)].length;
  if (opens !== 1) wrong.push("walk/app.mjs presses Control+k in " + opens + " places; the palette is opened by one shared routine, not a clone per tab");
  if (!/Source control/.test(app)) wrong.push('walk/app.mjs never waits on the "Source control" section, so the Git move has no ready wait of its own');
  if (wrong.length) return broken(wrong.join("; "));
  return held("moves holds " + keys.join(", ") + "; every dictionary move is one of them; Control+k is pressed in one routine; the Git move waits on Source control");
});
