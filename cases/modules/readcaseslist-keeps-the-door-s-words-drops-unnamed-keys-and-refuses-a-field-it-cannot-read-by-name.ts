// readCasesList (server/shared/cases-door.ts) reads `cases list --json` field by field into CaseListed rows
// (test-suite-screen, seam B): the live list reads whole, one row per case, each with exactly the twelve CaseListed
// keys and the word the door printed (CloudCLI derives no word); keys the type does not name are dropped; a word,
// state, writes or newest-run trigger outside the closed vocabularies, or a missing sentence, is refused in one
// sentence naming the field and the document; 'not run' and the nullable fields read as written.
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

const DOCUMENT = "cases list --json";
const LISTED = "area,card,epic,feature,name,newest_run,repo,sentence,state,suite,word,writes";
const CHECK = "at,saw,trigger,word";
const CARD = "board,card,title";

runCase(async () => {
  let door: any;
  try {
    door = await import("../../server/shared/cases-door.ts");
  } catch (error) {
    return broken("server/shared/cases-door.ts would not load: " + firstLine(error));
  }
  if (typeof door.readCasesList !== "function") return broken("server/shared/cases-door.ts exports no readCasesList");
  const body = JSON.parse(execFileSync(CASES, ["list", "--json"], { encoding: "utf8", maxBuffer: MAX, timeout: 120000 }));
  if (!Array.isArray(body) || body.length === 0) return broken("cases list --json answered no rows to read");

  const wrong: string[] = [];
  let rows: any[] = [];
  try {
    rows = door.readCasesList(body, DOCUMENT);
  } catch (error) {
    return broken("the live list of " + body.length + " cases was refused: " + firstLine(error));
  }
  if (!Array.isArray(rows) || rows.length !== body.length) {
    wrong.push("read " + (Array.isArray(rows) ? rows.length : typeof rows) + " rows of " + body.length);
  } else {
    for (let i = 0; i < rows.length && wrong.length < 3; i++) {
      const row = rows[i];
      if (keysOf(row) !== LISTED) wrong.push("row " + i + " carries " + keysOf(row));
      else if (row.word !== body[i].word || row.name !== body[i].name) wrong.push("row " + i + " reads " + row.name + " " + row.word + " where the door printed " + body[i].name + " " + body[i].word);
      else if (row.newest_run !== null && keysOf(row.newest_run) !== CHECK) wrong.push("row " + i + "'s newest_run carries " + keysOf(row.newest_run));
      else if (row.card !== null && keysOf(row.card) !== CARD) wrong.push("row " + i + "'s card carries " + keysOf(row.card));
    }
  }

  const sample = (): any[] => structuredClone(body.slice(0, 3));
  const spoils: Array<[string, (copy: any[]) => void]> = [
    ["word", (copy) => { copy[0].word = "passing"; }],
    ["state", (copy) => { copy[0].state = "retired"; }],
    ["writes", (copy) => { copy[0].writes = "sometimes"; }],
    ["trigger", (copy) => { copy[0].newest_run = { at: "2026-11-30T00:00:00Z", trigger: "cron", word: "held", saw: null }; }],
    ["sentence", (copy) => { delete copy[0].sentence; }],
  ];
  for (const [named, spoil] of spoils) {
    const copy = sample();
    spoil(copy);
    try {
      door.readCasesList(copy, DOCUMENT);
      wrong.push("a list with a spoiled " + named + " was read");
    } catch (error) {
      const said = String((error as any)?.message ?? error);
      if (!said.includes(named) || !said.includes(DOCUMENT) || said.includes("\n")) wrong.push("a spoiled " + named + " was refused as \"" + said.slice(0, 100) + "\"");
    }
  }

  const plain = sample();
  Object.assign(plain[0], { word: "not run", card: null, area: null, writes: null, newest_run: null, feature: null, epic: null });
  try {
    const first = door.readCasesList(plain, DOCUMENT)[0];
    if (first.word !== "not run" || first.card !== null || first.area !== null || first.writes !== null || first.newest_run !== null) {
      wrong.push("a 'not run' row with nulls read as " + JSON.stringify(first).slice(0, 120));
    }
  } catch (error) {
    wrong.push("a 'not run' row with nulls was refused: " + firstLine(error));
  }

  if (wrong.length > 0) return broken(wrong.join("; ").slice(0, 390));
  return held(rows.length + " live cases read with the door's own words and the twelve CaseListed keys; a spoiled word, state, writes, trigger and a missing sentence each refused by name");
});
