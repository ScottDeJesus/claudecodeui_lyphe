// protects: src/modules/project-creation-wizard/utils/pathUtils.ts
// writes: none
//
// getSuggestionRootPath picks the folder WorkspacePathField browses for suggestions. A path whose only
// separator is the leading "/" browses "/" (its children "/opt", "/srv" start with what was typed); a bare
// word or an empty value falls back to "~"; deeper and Windows drive paths keep their parent. Imports the
// module under node and calls it; nothing is written.

import { broken, held, runCase } from "../lib/case.mjs";

const UTILS = new URL("../../src/modules/project-creation-wizard/utils/pathUtils.ts", import.meta.url);
const PLACE = "src/modules/project-creation-wizard/utils/pathUtils.ts getSuggestionRootPath";

const EXPECT: Array<[string, string]> = [
  ["/opt", "/"],
  ["/srv", "/"],
  ["/hom", "/"],
  ["  /opt  ", "/"],
  ["opt", "~"],
  ["", "~"],
  ["/opt/sh", "/opt"],
  ["/home/lyphe/pro", "/home/lyphe"],
  ["~/pro", "~"],
  ["C:\\Us", "C:\\"],
];

runCase(async () => {
  const { getSuggestionRootPath } = await import(UTILS.href);
  const wrong: string[] = [];
  for (const [typed, root] of EXPECT) {
    const got = getSuggestionRootPath(typed);
    if (got !== root) wrong.push(JSON.stringify(typed) + " browses " + JSON.stringify(got) + ", want " + JSON.stringify(root));
  }
  // The caller keeps only children whose path starts with the typed value: "/" must hold "/opt" for "/op".
  const root = getSuggestionRootPath("/op");
  const child = root.replace(/[\\/]+$/, "") + "/opt";
  if (!child.startsWith("/op")) wrong.push('"/op" browses ' + JSON.stringify(root) + ", whose child " + JSON.stringify(child) + ' never starts with "/op"');
  if (wrong.length) return broken(PLACE + ": " + wrong.join("; "));
  return held(EXPECT.length + " inputs map to their root: top-level absolute → /, bare word or empty → ~, deeper and drive paths keep their parent");
});