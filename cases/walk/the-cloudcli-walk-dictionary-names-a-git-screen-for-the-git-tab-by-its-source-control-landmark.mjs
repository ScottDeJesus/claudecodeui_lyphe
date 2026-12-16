// protects: walk/screens.toml, src/modules/git-panel/GitPanel.tsx
// writes: none
//
// CloudCLI's walk dictionary names the Git tab of a chat (card c-2761): a [screen.git] entry on the chat's address, needing
// the session, seeded on the chat, reached by the git-tab move and found by the Source control section as its landmark, and
// the Git panel still draws that section under the label. Read from the files themselves; no browser, nothing written.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8");

/** The text of one [screen.<name>] table (up to the next table header), or null. */
function blockOf(text, name) {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => new RegExp("^\\s*\\[screen\\." + name + "\\]\\s*$").test(l));
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^\s*\[/.test(l));
  return rest.slice(0, end < 0 ? rest.length : end).filter((l) => !/^\s*#/.test(l)).join("\n");
}

runCase(async () => {
  let screens;
  let panel;
  try {
    screens = read("walk/screens.toml");
    panel = read("src/modules/git-panel/GitPanel.tsx");
  } catch (e) {
    return cannotRun("a file could not be read: " + e.message);
  }
  const wrong = [];
  const block = blockOf(screens, "git");
  if (block === null) {
    wrong.push("walk/screens.toml has no [screen.git] entry, so nothing opens the Git tab by name");
  } else {
    if (!/^\s*path\s*=\s*"\/session\/\{session\}"/m.test(block)) wrong.push('walk/screens.toml [screen.git]: path is not "/session/{session}"');
    if (!/^\s*needs\s*=\s*\[[^\]]*"session"/m.test(block)) wrong.push("walk/screens.toml [screen.git]: needs does not name session");
    if (!/^\s*seed\s*=.*activeTab\s*=\s*"chat"/m.test(block)) wrong.push('walk/screens.toml [screen.git]: seed is not activeTab = "chat"');
    if (!/^\s*move\s*=\s*"git-tab"/m.test(block)) wrong.push('walk/screens.toml [screen.git]: move is not "git-tab"');
    const mark = /^\s*landmark\s*=\s*\{([^}]*)\}/m.exec(block);
    if (!mark || !/role\s*=\s*"region"/.test(mark[1]) || !/name\s*=\s*"Source control"/.test(mark[1])) {
      wrong.push('walk/screens.toml [screen.git]: landmark is not role "region" named "Source control"');
    }
  }
  if (!/<section[^>]*aria-label="Source control"/.test(panel)) wrong.push('src/modules/git-panel/GitPanel.tsx draws no <section aria-label="Source control"> for the landmark to find');
  if (wrong.length) return broken(wrong.join("; "));
  return held('[screen.git] is on /session/{session} with its session need, chat seed, git-tab move and a region "Source control" landmark that GitPanel.tsx still draws');
});
