// protects: server/modules/rules/, server/shared/rules-types.ts, server/modules/memory-intake/memory-assert.ts
// writes: none
// The Rules lane's six routes on ground the case owns: createRulesModule() on a bare express app (the guard rides the real mount
// in server/index.ts, so it is not here), a scratch HOME holding three shelves and a hook manifest the case wrote, and a stand-in
// DOCSTORE_BIN that logs each argv. A written removal takes the rule's lines out (no line added, the file left 0444) and its
// resend is 409 RULE_CHANGED; a source not one of the three is 404; a token that is not a rule row is 404 on read and retire, and
// a malformed one never reaches the program; a retire carries the screen's reason and actor; /hooks answers GET alone and its
// manifest is never written; a docstore program that exits non-zero, or is not there, is 502 with its sentence.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";
import { DOOR_SENTENCE, LISTED_RULE, OTHER_TOKEN, RETIRE_TAIL, RULE_TOKEN, call, rulesGround, serveRouter } from "../lib/rules_lane.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const MODULE = "server/modules/rules/index.ts";
const OTHER_VERBS = ["POST", "PUT", "PATCH", "DELETE"];

const firstLine = (error: any) => String(error?.message ?? error).split("\n")[0];
const said = (r: any) => r.status + " " + JSON.stringify(r.json?.error ?? r.json ?? r.text).slice(0, 200);
const titlesOf = (source: any) => (Array.isArray(source?.rules) ? source.rules.map((rule: any) => rule?.title) : []).join("|");
const canon = (value: any) => JSON.stringify(value, Object.keys(LISTED_RULE).sort());

runCase(async (t: any) => {
  const ground = await rulesGround(t, "rules-routes");
  let mod: any;
  try {
    mod = await import(pathToFileURL(path.join(REPO, MODULE)).href);
  } catch (error: any) {
    return broken(MODULE + " does not load — " + firstLine(error));
  }
  if (typeof mod.createRulesModule !== "function") return broken(MODULE + " exports no createRulesModule");
  const base = await serveRouter(t, mod.createRulesModule());
  const wrong: string[] = [];

  const listed = await call(base, "GET", "/written");
  const sources = listed.json?.sources;
  if (listed.status !== 200 || !Array.isArray(sources)) return broken("GET /written answered " + said(listed));
  const order = sources.map((source: any) => source?.id).join(",");
  if (order !== "claude,rules,requirements") wrong.push("GET /written listed the sources " + order);
  if (titlesOf(sources[0]) !== "Alpha rule|Beta rule") wrong.push("GET /written read CLAUDE.md as " + titlesOf(sources[0]));
  if (titlesOf(sources[1]) !== "First|Second|A paragraph rule.") wrong.push("GET /written read RULES.md as " + titlesOf(sources[1]));
  if (sources.some((source: any) => source?.missing !== false)) wrong.push("GET /written called a shelf that is there missing");
  const alpha = (sources[0]?.rules ?? []).find((rule: any) => rule?.title === "Alpha rule");
  if (!alpha || typeof alpha.id !== "string") return broken("GET /written carried no Alpha rule with an id: " + JSON.stringify(sources[0]).slice(0, 200));

  const shelf = ground.shelf("CLAUDE.md");
  const before = fs.readFileSync(shelf, "utf8");
  const route = "/written/claude/" + encodeURIComponent(alpha.id);
  const removed = await call(base, "DELETE", route);
  const after = fs.readFileSync(shelf, "utf8");
  if (removed.status !== 200) wrong.push("DELETE " + route + " answered " + said(removed));
  else if (removed.json?.source?.id !== "claude" || titlesOf(removed.json.source) !== "Beta rule") {
    wrong.push("the written DELETE answered the source " + JSON.stringify(removed.json?.source).slice(0, 200));
  }
  if (after.includes("Alpha")) wrong.push("the removed rule's lines are still in CLAUDE.md");
  const kept = new Set(before.split("\n"));
  const added = after.split("\n").filter((line) => !kept.has(line));
  if (added.length > 0) wrong.push("the removal wrote lines the shelf did not hold: " + JSON.stringify(added));
  const mode = fs.statSync(shelf).mode & 0o777;
  if (mode !== 0o444) wrong.push("CLAUDE.md is mode " + mode.toString(8) + " after the removal, not 444");
  const resent = await call(base, "DELETE", route);
  if (resent.status !== 409 || resent.json?.error?.code !== "RULE_CHANGED") wrong.push("the resent DELETE answered " + said(resent) + ", not 409 RULE_CHANGED");
  if (fs.readFileSync(shelf, "utf8") !== after) wrong.push("the resent DELETE changed CLAUDE.md");
  const nowhere = await call(base, "DELETE", "/written/nowhere/" + encodeURIComponent(alpha.id));
  if (nowhere.status !== 404) wrong.push("DELETE of the source nowhere answered " + said(nowhere));

  const rows = await call(base, "GET", "/docstore");
  if (rows.status !== 200 || canon(rows.json?.rows) !== canon([LISTED_RULE])) wrong.push("GET /docstore answered " + rows.status + " " + JSON.stringify(rows.json).slice(0, 200));
  const row = await call(base, "GET", "/docstore/" + RULE_TOKEN);
  const body = row.json?.row;
  if (row.status !== 200 || body?.token !== RULE_TOKEN || body?.body !== "The case rule's body." || body?.updatedAt !== "2026-11-30T00:00:00Z") {
    wrong.push("GET /docstore/" + RULE_TOKEN + " answered " + row.status + " " + JSON.stringify(row.json).slice(0, 200));
  }
  const probeRow = await call(base, "GET", "/docstore/" + OTHER_TOKEN);
  if (probeRow.status !== 404) wrong.push("GET of a row of another kind answered " + said(probeRow) + ", not 404");
  const malformed = await call(base, "GET", "/docstore/not-a-token");
  if (malformed.status !== 404) wrong.push("GET of a malformed token answered " + said(malformed) + ", not 404");
  const refusedRetire = await call(base, "DELETE", "/docstore/" + OTHER_TOKEN);
  if (refusedRetire.status !== 404) wrong.push("DELETE of a row of another kind answered " + said(refusedRetire) + ", not 404");
  const retired = await call(base, "DELETE", "/docstore/" + RULE_TOKEN);
  if (retired.status !== 200 || retired.json?.retired !== RULE_TOKEN) wrong.push("DELETE /docstore/" + RULE_TOKEN + " answered " + said(retired));
  const argv = ground.argv();
  if (argv.some((args: string[]) => args.includes("not-a-token"))) wrong.push("a malformed token reached the docstore program");
  if (argv.some((args: string[]) => args[0] === "retire" && args[1] === OTHER_TOKEN)) wrong.push("a row of another kind was handed to docstore retire");
  const retires = argv.filter((args: string[]) => args[0] === "retire");
  if (retires.length !== 1 || JSON.stringify(retires[0]) !== JSON.stringify(["retire", RULE_TOKEN, ...RETIRE_TAIL])) {
    wrong.push("docstore retire ran as " + JSON.stringify(retires));
  }

  const manifestBefore = fs.readFileSync(ground.manifest);
  const hooks = await call(base, "GET", "/hooks");
  const events = hooks.json?.events;
  if (hooks.status !== 200 || !Array.isArray(events)) wrong.push("GET /hooks answered " + said(hooks));
  else {
    const shape = events.map((event: any) => event?.name + ":" + (Array.isArray(event?.rows) ? event.rows.length : "?")).join(",");
    if (shape !== "PreToolUse:2,Stop:1") wrong.push("GET /hooks read the manifest as " + shape);
    const [first, second] = events[0]?.rows ?? [];
    if (first?.matcher !== "Bash" || first?.timeout !== 10 || second?.matcher !== null || second?.timeout !== null) {
      wrong.push("GET /hooks carried the rows " + JSON.stringify([first, second]).slice(0, 300));
    }
  }
  for (const verb of OTHER_VERBS) {
    const answered = await call(base, verb, "/hooks");
    if ((answered.status >= 200 && answered.status < 300) || answered.status >= 500) wrong.push(verb + " /hooks answered " + answered.status);
  }
  if (!fs.readFileSync(ground.manifest).equals(manifestBefore)) wrong.push("the hook manifest's bytes changed");

  process.env.DOCSTORE_BIN = ground.failing;
  const failed = await call(base, "GET", "/docstore");
  if (failed.status !== 502 || !String(failed.json?.error?.message ?? "").includes(DOOR_SENTENCE)) {
    wrong.push("a docstore that exits 1 answered " + said(failed) + ", not 502 with its sentence");
  }
  process.env.DOCSTORE_BIN = ground.missing;
  for (const [verb, where] of [["GET", "/docstore"], ["GET", "/docstore/" + RULE_TOKEN], ["DELETE", "/docstore/" + RULE_TOKEN]]) {
    const absent = await call(base, verb, where);
    if (absent.status !== 502 || String(absent.json?.error?.message ?? "") === "") wrong.push("a docstore that is not there answered " + verb + " " + where + " " + said(absent));
  }

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("GET /written 3 sources; written DELETE 200, lines gone, 0444, resend 409 RULE_CHANGED, unknown source 404; docstore list/get 200, other kind and malformed 404 (never run), retire 200 with the screen's reason and actor, other kind 404; /hooks GET 200, " + OTHER_VERBS.join("/") + " refused, manifest unchanged; exit 1 and a missing program 502 with a sentence");
});
