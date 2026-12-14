// protects: src/modules/kanban/utils/walkModel.ts
// writes: none
//
// card-b-153-c-2595: a card's tags are free text, and FLOW_TAGS is a plain object. A tag named like an Object.prototype
// member (constructor, toString, valueOf, hasOwnProperty, __proto__) must be read as a name: never the card's flow, never
// in front of the real flow tag behind it, never dropped from the plain tag chips. Pure functions, imported in node.
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WALK = path.join(REPO, "src/modules/kanban/utils/walkModel.ts");
const PROTO = ["constructor", "toString", "valueOf", "hasOwnProperty", "__proto__"];
const firstLine = (e: unknown): string => String((e as Error)?.message ?? e).split("\n")[0];
const show = (v: unknown): string => JSON.stringify(v ?? null);

runCase(async () => {
  let walk: any;
  try { walk = await import(pathToFileURL(WALK).href); }
  catch (e) { return cannotRun("walkModel.ts would not load: " + firstLine(e)); }
  for (const fn of ["flowOf", "kindWordKey", "plainTagsOf"]) {
    if (typeof walk[fn] !== "function") return broken("walkModel.ts exports no " + fn);
  }
  const control = walk.flowOf(["urgent", "ui-change"]);
  if (control?.flow !== "change" || control?.wordKey !== "kanban.flow.change") return broken("walkModel.ts flowOf([urgent, ui-change]) read " + show(control) + ", not the change flow");
  const wrong: string[] = [];
  for (const name of PROTO) {
    const flow = walk.flowOf([name, "bug"]);
    if (flow?.flow !== "bug" || flow?.tag !== "bug" || flow?.wordKey !== "kanban.flow.bug") wrong.push("flowOf([" + name + ", bug]) read " + show(flow));
    const kind = walk.kindWordKey([name, "bug"], null);
    if (kind !== "kanban.flow.bug") wrong.push("kindWordKey([" + name + ", bug]) read " + show(kind));
    const alone = walk.flowOf([name]);
    if (alone !== null) wrong.push("flowOf([" + name + "]) read " + show(alone));
  }
  const plain = walk.plainTagsOf([...PROTO, "bug", "ui-change", "tweak", "related:c-1", "urgent"]);
  const want = [...PROTO, "urgent"];
  if (show(plain) !== show(want)) wrong.push("plainTagsOf read " + show(plain) + ", not " + show(want));
  if (wrong.length > 0) return broken("walkModel.ts: " + wrong.join("; "));
  return held("walkModel.ts: constructor, toString, valueOf, hasOwnProperty and __proto__ read as plain tags; [<name>, bug] reads the bug flow and its word; ui-change still reads change");
});
