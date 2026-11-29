// protects: src/modules/cerberus/fixes/fixModel.ts, src/modules/cerberus/fixes/fixTypes.ts, src/modules/i18n/locales/en/common.json
// writes: none
//
// The Fixes page's sections (cerberus--fix-pipeline, phase 9): fixModel.ts's fixSections sorts a CerberusFixView into the page's
// sections in the design's order, Waiting for you · Not being worked · Being fixed · Waiting its turn · Being diagnosed · Fixed
// lately, an empty one not drawn. Each section is read by its en title (cerberus.fixes.section.<id>), so an id may change and
// the order may not. A standing whose next move is a person's (asking, offered, suggested) waits for you; watching may sit in any
// one section, never none. pillOf's word in en is Fixable for a fixable size and Feature-size for a feature size.
// fixModel.ts is imported in node (its imports are types); nothing is drawn.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ORDER = ["Waiting for you", "Not being worked", "Being fixed", "Waiting its turn", "Being diagnosed", "Fixed lately"];
const KINDS = ["watching", "diagnosing", "queued", "fixing", "asking", "offered", "suggested", "not_worked", "fixed"];
const UNDER: Record<string, string> = {
  asking: "Waiting for you", offered: "Waiting for you", suggested: "Waiting for you", not_worked: "Not being worked",
  fixing: "Being fixed", queued: "Waiting its turn", diagnosing: "Being diagnosed", fixed: "Fixed lately",
};

function problem(kind: string, n: number): any {
  return {
    node: "node-" + n, key: "svc/check-" + n, label: "Check " + n, status: kind === "fixed" ? "ok" : "fail", since: 1795900000000,
    standing: { kind, words: kind, why: null, can: kind === "not_worked" ? "restart" : null },
    sizing: null, diagnosisId: null, ticket: null, proposalId: null, entryId: null,
  };
}
const view = (problems: any[], fixedLately: any[] = []) => ({ board: { id: "b", name: "Cerberus", autonomy: true }, fixers: 1, problems, fixedLately });

runCase(async () => {
  let model: any;
  try {
    model = await import(pathToFileURL(path.join(REPO, "src/modules/cerberus/fixes/fixModel.ts")).href);
  } catch (error: any) {
    return broken("src/modules/cerberus/fixes/fixModel.ts would not load — " + String(error?.message ?? error).split("\n")[0]);
  }
  if (typeof model.fixSections !== "function") return broken("fixModel.ts exports no fixSections");
  const en = JSON.parse(await readFile(path.join(REPO, "src/modules/i18n/locales/en/common.json"), "utf8"));
  const titles = en?.cerberus?.fixes?.section ?? {};
  const named = (sections: any[]) => sections.map((s) => titles[s.id] ?? "<no en title for " + s.id + ">");
  const wrong: string[] = [];
  const all = model.fixSections(view(KINDS.filter((k) => k !== "fixed").map((k, i) => problem(k, i)), [problem("fixed", 99)]));
  const got = named(all);
  if (JSON.stringify(got) !== JSON.stringify(ORDER)) wrong.push("with every standing the sections read " + got.join(" · "));
  const seen = new Map<string, string[]>();
  for (const s of all) for (const p of s.problems) seen.set(p.standing.kind, [...(seen.get(p.standing.kind) ?? []), titles[s.id]]);
  for (const k of KINDS) {
    const under = seen.get(k) ?? [];
    if (under.length !== 1) wrong.push(k + " sits under " + under.length + " sections");
    else if (UNDER[k] && under[0] !== UNDER[k]) wrong.push(k + " sits under " + under[0] + ", not " + UNDER[k]);
  }
  const one = named(model.fixSections(view([problem("not_worked", 1)])));
  if (JSON.stringify(one) !== JSON.stringify(["Not being worked"])) wrong.push("one problem nobody works draws " + (one.join(" · ") || "nothing"));
  const none = model.fixSections(view([]));
  if (none.length !== 0) wrong.push("an empty view draws " + none.length + " sections");
  if (typeof model.pillOf !== "function") wrong.push("fixModel.ts exports no pillOf");
  else {
    const pills = en?.cerberus?.fixes?.pill ?? {};
    const fixable = pills[model.pillOf({ ...problem("offered", 5), sizing: { size: "fixable", by: "command", why: "w" } })];
    const feature = pills[model.pillOf({ ...problem("suggested", 6), sizing: { size: "feature", kind: "too-big", why: "w", title: "t", words: "w" } })];
    if (fixable !== "Fixable") wrong.push("a fixable size reads " + JSON.stringify(fixable));
    if (feature !== "Feature-size") wrong.push("a feature size reads " + JSON.stringify(feature));
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("sections read " + got.join(" · ") + "; watching sits under " + (seen.get("watching") ?? []).join("") + "; one not-worked problem draws one section, none draws none; pills Fixable and Feature-size");
});
