// readCaseWhole (server/shared/cases-door.ts) reads `cases show NAME --suite SUITE --json` field by field into a
// CaseWhole (test-suite-screen, seam B): a live lyphecli case's whole reads with exactly CaseWhole's keys (plan, phase
// and chain dropped) and its runs whole; a triage row's cure (a walk id) becomes the boolean cure and the id goes no
// further; a cause, run word or run trigger outside the closed vocabularies, a non-text protects entry or a missing
// created_at is refused in one sentence naming the field and the document. The case read is whichever active lyphecli
// case with a run the door lists first, so no one case's row is leaned on.
//
// protects: server/shared/cases-door.ts, server/shared/document-fields.ts
// writes: none

import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const CASES = path.join(os.homedir(), ".claude", "scripts", "cases");
const firstLine = (error: unknown): string => String((error as any)?.message ?? error).split("\n")[0].slice(0, 160);
const keysOf = (value: unknown): string => Object.keys(value as object).sort().join(",");
const MAX = 64 * 1024 * 1024;

const WHOLE = "area,card,created_at,epic,feature,file,name,newest_run,protects,reason,repo,runs,sentence,state,suite,triage,word,writes";
const RUN = "at,duration_ms,exit_code,saw,trigger,word";
const CHECK = "at,saw,trigger,word";
const TRIAGE = "at,by,cause,cure,note";
const WALK = "chain-athena-stand-in-cure-walk-20261130-000000-abcd";

runCase(async () => {
  let door: any;
  try {
    door = await import("../../server/shared/cases-door.ts");
  } catch (error) {
    return broken("server/shared/cases-door.ts would not load: " + firstLine(error));
  }
  if (typeof door.readCaseWhole !== "function") return broken("server/shared/cases-door.ts exports no readCaseWhole");
  const listed = JSON.parse(execFileSync(CASES, ["list", "--suite", "lyphecli", "--json"], { encoding: "utf8", maxBuffer: MAX, timeout: 120000 }));
  const pick = Array.isArray(listed) ? listed.find((row: any) => row.state === "active" && row.newest_run) : undefined;
  if (!pick) return broken("cases list --suite lyphecli --json answered no active case with a run");
  const document = "cases show " + pick.name + " --suite lyphecli --json";
  const body = JSON.parse(execFileSync(CASES, ["show", pick.name, "--suite", "lyphecli", "--json"], { encoding: "utf8", maxBuffer: MAX, timeout: 120000 }));

  const wrong: string[] = [];
  let whole: any;
  try {
    whole = door.readCaseWhole(body, document);
  } catch (error) {
    return broken("the live whole of " + pick.name + " was refused: " + firstLine(error));
  }
  if (keysOf(whole) !== WHOLE) wrong.push("the whole carries " + keysOf(whole));
  if (whole.word !== body.word) wrong.push("the whole reads " + whole.word + " where the door printed " + body.word);
  if (!Array.isArray(whole.runs) || whole.runs.length !== body.runs.length) wrong.push("read " + (whole.runs?.length ?? "no") + " runs of " + body.runs.length);
  else if (whole.runs.some((run: any) => keysOf(run) !== RUN)) wrong.push("a run carries " + keysOf(whole.runs.find((run: any) => keysOf(run) !== RUN)));
  if (JSON.stringify(whole.protects) !== JSON.stringify(body.protects)) wrong.push("protects read as " + JSON.stringify(whole.protects).slice(0, 80));
  if (whole.newest_run !== null && whole.newest_run !== undefined && keysOf(whole.newest_run) !== CHECK) wrong.push("newest_run carries " + keysOf(whole.newest_run));

  const sample = (): any => {
    const copy = structuredClone(body);
    if (copy.runs.length === 0) copy.runs.push({ at: "2026-11-30T00:00:00Z", trigger: "hand", word: "held", saw: null, exit_code: 0, duration_ms: 1 });
    copy.triage = [
      { at: "2026-11-30T00:00:00Z", cause: "regression", note: "the culprit file", cure: WALK, by: "athena" },
      { at: "2026-11-29T00:00:00Z", cause: "flaky", note: "rewritten", cure: null, by: "athena" },
    ];
    return copy;
  };
  try {
    const ruled = door.readCaseWhole(sample(), document);
    const [walked, unwalked] = ruled.triage;
    if (walked?.cure !== true || unwalked?.cure !== false) wrong.push("the triage cures read as " + JSON.stringify([walked?.cure, unwalked?.cure]));
    if (ruled.triage.some((row: any) => keysOf(row) !== TRIAGE)) wrong.push("a triage row carries " + keysOf(ruled.triage[0]));
    if (JSON.stringify(ruled).includes(WALK)) wrong.push("the cure walk's id travelled into the answer");
  } catch (error) {
    wrong.push("a whole with two triage rows was refused: " + firstLine(error));
  }

  const spoils: Array<[string, (copy: any) => void]> = [
    ["cause", (copy) => { copy.triage[0].cause = "mystery"; }],
    ["word", (copy) => { copy.runs[0].word = "passed"; }],
    ["trigger", (copy) => { copy.runs[0].trigger = "cron"; }],
    ["protects", (copy) => { copy.protects = [1]; }],
    ["created_at", (copy) => { delete copy.created_at; }],
  ];
  for (const [named, spoil] of spoils) {
    const copy = sample();
    spoil(copy);
    try {
      door.readCaseWhole(copy, document);
      wrong.push("a whole with a spoiled " + named + " was read");
    } catch (error) {
      const said = String((error as any)?.message ?? error);
      if (!said.includes(named) || !said.includes(document) || said.includes("\n")) wrong.push("a spoiled " + named + " was refused as \"" + said.slice(0, 100) + "\"");
    }
  }

  if (wrong.length > 0) return broken(wrong.join("; ").slice(0, 390));
  return held(pick.name.slice(0, 60) + " read whole with " + whole.runs.length + " runs and CaseWhole's keys; a cure walk read as true and its id dropped; cause, word, trigger, protects and created_at each refused by name");
});
