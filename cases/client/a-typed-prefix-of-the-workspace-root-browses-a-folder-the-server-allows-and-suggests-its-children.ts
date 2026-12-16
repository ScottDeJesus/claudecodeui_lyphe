// protects: src/modules/project-creation-wizard/utils/pathUtils.ts, src/modules/project-creation-wizard/WorkspacePathField.tsx
// writes: none
//
// WorkspacePathField browses getSuggestionRootPath(typed) through /api/file-tree/browse-filesystem, which
// refuses 403 any folder validateWorkspacePath refuses (outside WORKSPACES_ROOT), retries the folder
// getSuggestionRetryPath names, then keeps children whose path starts with what was typed. For prefixes of the
// workspace root itself, the folder the browse ends on (after that one retry) must be one the server allows and
// must hold such a child. Reads the real validator and the real folder; writes nothing.

import fs from "node:fs";
import path from "node:path";
import { broken, held, runCase } from "../lib/case.mjs";

const UTILS = new URL("../../src/modules/project-creation-wizard/utils/pathUtils.ts", import.meta.url);
const SERVER = new URL("../../server/shared/utils.ts", import.meta.url);
const PLACE = "src/modules/project-creation-wizard/utils/pathUtils.ts getSuggestionRetryPath";
const HTTP_FORBIDDEN = 403;

runCase(async () => {
  const { getSuggestionRootPath, getSuggestionRetryPath } = await import(UTILS.href);
  const { WORKSPACES_ROOT, validateWorkspacePath } = await import(SERVER.href);
  const root = fs.realpathSync(WORKSPACES_ROOT);
  const parts = root.split("/").filter(Boolean);
  const typedList = [("/" + parts[0]).slice(0, 4)];
  if (parts.length > 1) typedList.push("/" + parts[0] + "/" + parts[1].slice(0, 2));
  const wrong: string[] = [];
  for (const typed of typedList) {
    const first = getSuggestionRootPath(typed);
    const firstVerdict = await validateWorkspacePath(path.resolve(first === "~" ? WORKSPACES_ROOT : first));
    const browse = firstVerdict.valid ? first : getSuggestionRetryPath(first, HTTP_FORBIDDEN);
    if (browse === null || browse === undefined) { wrong.push(JSON.stringify(typed) + " browses " + JSON.stringify(first) + ", which the server refuses (" + firstVerdict.error + "), and getSuggestionRetryPath names no retry"); continue; }
    const expanded = browse === "~" ? WORKSPACES_ROOT : browse.startsWith("~/") ? path.join(WORKSPACES_ROOT, browse.slice(2)) : browse;
    const v = await validateWorkspacePath(path.resolve(expanded));
    if (!v.valid) { wrong.push(JSON.stringify(typed) + " browses " + JSON.stringify(browse) + ", which the server refuses: " + v.error); continue; }
    const real = v.resolvedPath || path.resolve(expanded);
    const kids = fs.readdirSync(real, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(real, d.name));
    if (!kids.some((k) => k.toLowerCase().startsWith(typed.toLowerCase()))) wrong.push(JSON.stringify(typed) + " browses " + JSON.stringify(browse) + ", none of whose folders starts with it");
  }
  if (wrong.length) return broken(PLACE + ": " + wrong.join("; "));
  return held(typedList.length + " prefixes of the workspace root " + root + " end on a folder the server allows and that holds a matching child");
});