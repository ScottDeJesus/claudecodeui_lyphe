// protects: src/, server/, src/modules/project-workspace/hooks/useProjectsState.ts, src/modules/project-workspace/context/ProjectsStateContext.tsx, src/modules/project-workspace/controllers/ProjectEffects.tsx
// writes: none
//
// THE PHONE MENU'S OPEN STATE STAYS GONE (card "Clears out leftover code for a phone menu that can no longer open").
// Nothing can open the phone sidebar any more, so its state is dead code: no source file under src/ or server/ may
// name sidebarOpen, setSidebarOpen or handleOpenSidebar, and the three select callbacks of useProjectsState.ts —
// which once closed that menu under isMobile — neither read isMobile nor list it in their dependencies.
// A reading of the files as they stand.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TREES = ["src", "server"];
const DEAD = /\b(?:sidebarOpen|setSidebarOpen|handleOpenSidebar)\b/;
const HOOK = "src/modules/project-workspace/hooks/useProjectsState.ts";
const CALLBACKS = ["handleProjectSelect", "handleSessionSelect", "handleNewSession"];
const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
const SKIP = new Set(["node_modules", "dist", ".git"]);

function sources(dir, found = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) sources(full, found);
    else if (SOURCE.test(entry.name)) found.push(full);
  }
  return found;
}

/** The text of `const <name> = useCallback( … )`, body and dependency list, or null when it is not there. */
function callbackText(text, name) {
  const start = text.search(new RegExp("const\\s+" + name + "\\s*=\\s*useCallback\\s*\\("));
  if (start < 0) return null;
  let depth = 0;
  for (let at = text.indexOf("(", start); at < text.length; at += 1) {
    if (text[at] === "(") depth += 1;
    else if (text[at] === ")" && (depth -= 1) === 0) return text.slice(start, at + 1);
  }
  return null;
}

runCase(async () => {
  const faults = [];
  let read = 0;
  for (const tree of TREES) {
    const dir = path.join(REPO, tree);
    if (!fs.existsSync(dir)) return cannotRun(tree + "/ is not on disk at " + dir);
    for (const file of sources(dir)) {
      read += 1;
      fs.readFileSync(file, "utf8").split("\n").forEach((line, index) => {
        const hit = DEAD.exec(line);
        if (hit) faults.push(path.relative(REPO, file) + ":" + (index + 1) + " names " + hit[0]);
      });
    }
  }
  let hook;
  try {
    hook = fs.readFileSync(path.join(REPO, HOOK), "utf8");
  } catch (error) {
    return cannotRun(HOOK + " could not be read: " + String(error));
  }
  const present = CALLBACKS.filter((name) => callbackText(hook, name) !== null);
  if (present.length === 0) return cannotRun(HOOK + " defines none of " + CALLBACKS.join(", ") + " as a useCallback");
  for (const name of present) {
    if (/\bisMobile\b/.test(callbackText(hook, name))) faults.push(HOOK + " " + name + " still reads or depends on isMobile");
  }
  if (faults.length > 0) return broken(faults.slice(0, 12).join("; ") + (faults.length > 12 ? " (+" + (faults.length - 12) + " more)" : ""));
  return held(read + " source files under src/ and server/ name none of sidebarOpen, setSidebarOpen, handleOpenSidebar, and " + present.join(", ") + " read no isMobile");
});
