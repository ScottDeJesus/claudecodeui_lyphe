// protects: cases/client/a-typed-prefix-of-the-workspace-root-browses-a-folder-the-server-allows-and-suggests-its-children.ts, src/modules/project-creation-wizard/WorkspacePathField.tsx, cases/client/a-top-level-workspace-path-browses-root-for-suggestions-and-a-bare-word-browses-home.ts, src/modules/project-creation-wizard/utils/pathUtils.ts
// writes: none
//
// The server browses only inside WORKSPACES_ROOT and answers 403 for any other folder, so a typed prefix of the
// root ("/hom", "/home/ly") makes getSuggestionRootPath name a folder ("/", "/home") the server refuses. That
// function is a pure parent-of-typed-text helper and keeps answering "/" for "/hom" (the neighbouring case pins
// it); the retry after the refusal is decided by getSuggestionRetryPath(browsedPath, status) in pathUtils.ts,
// which WorkspacePathField.tsx calls, and the case that judges the typed-prefix promise judges that retry.
// Reads the real validator, the real folder and three source files; writes nothing.

import fs from "node:fs";
import path from "node:path";
import { broken, held, runCase } from "../lib/case.mjs";

const UTILS = new URL("../../src/modules/project-creation-wizard/utils/pathUtils.ts", import.meta.url);
const SERVER = new URL("../../server/shared/utils.ts", import.meta.url);
const FIELD = new URL("../../src/modules/project-creation-wizard/WorkspacePathField.tsx", import.meta.url);
const TYPED_PREFIX_CASE = new URL("./a-typed-prefix-of-the-workspace-root-browses-a-folder-the-server-allows-and-suggests-its-children.ts", import.meta.url);
const P_UTILS = "src/modules/project-creation-wizard/utils/pathUtils.ts";
const P_FIELD = "src/modules/project-creation-wizard/WorkspacePathField.tsx";
const P_TYPED = "cases/client/a-typed-prefix-of-the-workspace-root-browses-a-folder-the-server-allows-and-suggests-its-children.ts";
const P_TOP = "cases/client/a-top-level-workspace-path-browses-root-for-suggestions-and-a-bare-word-browses-home.ts";
const HELPER = "getSuggestionRetryPath";

runCase(async () => {
  const wrong = new Map<string, string[]>();
  const fail = (place: string, why: string) => wrong.set(place, [...(wrong.get(place) ?? []), why]);

  const utils: Record<string, any> = await import(UTILS.href);
  const { WORKSPACES_ROOT, validateWorkspacePath } = await import(SERVER.href);
  const { getSuggestionRootPath } = utils;
  const retry = utils[HELPER];

  // The root function keeps its contract: it cannot know the server's root (the neighbouring case's promise).
  if (getSuggestionRootPath("/hom") !== "/" || getSuggestionRootPath("/opt") !== "/" || getSuggestionRootPath("opt") !== "~") {
    fail(P_TOP, "getSuggestionRootPath no longer answers / for /hom and /opt and ~ for a bare word");
  }

  // The retry decision, as a pure function node can run.
  if (typeof retry !== "function") {
    fail(P_UTILS, HELPER + " is not exported, so the decision to retry the workspace root after a refused folder lives only in the component");
  } else {
    const table: Array<[string, number | undefined, string | null]> = [
      ["/", 403, "~"], ["/home", 403, "~"], ["~", 403, null], ["/", 500, null], ["/", undefined, null], ["/opt", 404, null],
    ];
    for (const [browsed, status, want] of table) {
      const got = retry(browsed, status);
      if (got !== want) fail(P_UTILS, HELPER + "(" + JSON.stringify(browsed) + ", " + status + ") answers " + JSON.stringify(got) + ", want " + JSON.stringify(want));
    }
  }

  // The real server's word on each folder, and the real folder's children.
  const root = fs.realpathSync(WORKSPACES_ROOT);
  const parts = root.split("/").filter(Boolean);
  const typedList = [("/" + parts[0]).slice(0, 4)];
  if (parts.length > 1) typedList.push("/" + parts[0] + "/" + parts[1].slice(0, 2));
  const expand = (p: string) => (p === "~" ? WORKSPACES_ROOT : p.startsWith("~/") ? path.join(WORKSPACES_ROOT, p.slice(2)) : p);
  for (const typed of typedList) {
    const first = getSuggestionRootPath(typed);
    const v1 = await validateWorkspacePath(path.resolve(expand(first)));
    let folder = first;
    if (!v1.valid) {
      const next = typeof retry === "function" ? retry(first, 403) : null;
      if (next === null || next === undefined) { fail(P_UTILS, JSON.stringify(typed) + " browses " + JSON.stringify(first) + ", which the server refuses (" + v1.error + "), and " + HELPER + " names no retry"); continue; }
      folder = next;
    }
    const v2 = await validateWorkspacePath(path.resolve(expand(folder)));
    if (!v2.valid) { fail(P_UTILS, JSON.stringify(typed) + " ends on " + JSON.stringify(folder) + ", which the server refuses: " + v2.error); continue; }
    const real = v2.resolvedPath || path.resolve(expand(folder));
    const kids = fs.readdirSync(real, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(real, d.name));
    if (!kids.some((k) => k.toLowerCase().startsWith(typed.toLowerCase()))) fail(P_UTILS, JSON.stringify(typed) + " ends on " + JSON.stringify(folder) + ", none of whose folders starts with it");
  }

  // The component takes its retry from the helper; the typed-prefix case judges that retry.
  const field = fs.readFileSync(FIELD, "utf8");
  const imported = new RegExp("import\\s*\\{[^}]*\\b" + HELPER + "\\b[^}]*\\}\\s*from\\s*'@/modules/project-creation-wizard/utils/pathUtils'").test(field);
  if (!imported || !new RegExp("\\b" + HELPER + "\\(").test(field)) fail(P_FIELD, "does not import and call " + HELPER + " from utils/pathUtils; the retry decision is made inline");
  if (!fs.readFileSync(TYPED_PREFIX_CASE, "utf8").includes(HELPER)) fail(P_TYPED, "still judges getSuggestionRootPath alone, which cannot know the server's workspace root; it must assert " + HELPER);

  // The verdict line is cut near 400 characters: every failing place is named first, each with the start of its reason.
  if (wrong.size) {
    for (const [place, why] of wrong) console.error(place + ": " + why.join("; "));
    return broken([...wrong].map(([place, why]) => place + ": " + why[0].slice(0, 48)).join(" | "));
  }
  return held(typedList.length + " prefixes of the workspace root " + root + " retry '~' after the refused folder, through " + HELPER + ", which the component calls");
});