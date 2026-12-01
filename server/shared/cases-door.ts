/**
 * The regression cases' one door on the server: where its binary is, the wire types of what it prints,
 * and the readers of `cases list --json` and `cases show NAME --suite SUITE --json`. Every module that
 * runs `cases` composes its binary here, so the operator's `CASES_BIN` moves all of them at once.
 *
 * The door is another program, so its bodies are read field by field, as `readCasesStats` reads its
 * stats: a field this build cannot read, a word outside the closed vocabularies included, is refused in
 * one sentence naming the field and the document, never defaulted. A case's word is the door's to
 * derive; this file prints the word it was given and decides none. Keys the types do not name (plan,
 * phase, chain, and the list's created_at, file and protects) are dropped here.
 */

import { each, field, isCountOrNull, isRecord, isText, isTextOrNull, need, oneOf } from '@/shared/document-fields.js';
import { expandHome } from '@/shared/utils.js';

/** The cases binary, unless the operator moved it (`CASES_BIN`). */
export function casesBin(env: NodeJS.ProcessEnv = process.env): string {
  return expandHome(env.CASES_BIN || '~/.claude/scripts/cases');
}

export type CaseWord = 'holding' | 'broken' | 'regressed' | 'not run' | "can't run" | 'draft';
export type CaseRunWord = 'held' | 'broken' | 'cannot-run';
export type CaseRunTrigger = 'written' | 'build' | 'nightly' | 'rerun' | 'hand';
export type CaseCheck = { at: string; trigger: CaseRunTrigger; word: CaseRunWord; saw: string | null };
export type CaseCard = { board: string; card: string; title: string };
export type CaseListed = {
  suite: string;
  repo: string;
  name: string;
  area: string | null;
  state: 'draft' | 'active';
  word: CaseWord;
  sentence: string;
  writes: 'none' | 'live' | null;
  feature: string | null;
  epic: string | null;
  card: CaseCard | null;
  newest_run: CaseCheck | null;
};
export type CaseRun = CaseCheck & { exit_code: number | null; duration_ms: number | null };
/** One triage ruling. `cure` says a cure walk was launched; the walk's id stays with the door. */
export type CaseTriage = { at: string; cause: 'regression' | 'outdated' | 'flaky'; note: string; by: string; cure: boolean };
export type CaseWhole = CaseListed & {
  created_at: string;
  file: string | null;
  protects: string[];
  reason: string | null;
  runs: CaseRun[];
  triage: CaseTriage[];
};

export const CASE_WORDS: readonly CaseWord[] = ['holding', 'broken', 'regressed', 'not run', "can't run", 'draft'];
export const RUN_WORDS: readonly CaseRunWord[] = ['held', 'broken', 'cannot-run'];
export const RUN_TRIGGERS: readonly CaseRunTrigger[] = ['written', 'build', 'nightly', 'rerun', 'hand'];
const CASE_STATES: readonly CaseListed['state'][] = ['draft', 'active'];
const WRITES_WORDS: readonly NonNullable<CaseListed['writes']>[] = ['none', 'live'];
const TRIAGE_CAUSES: readonly CaseTriage['cause'][] = ['regression', 'outdated', 'flaky'];

/** `cases list --json`: every case, in the door's own order. */
export function readCasesList(body: unknown, document: string): CaseListed[] {
  let index = 0;
  return each(body, 'body', (entry) => readListed(entry, `[${index++}]`, document), document);
}

/** `cases show NAME --suite SUITE --json`: one case whole, its runs and its triage. */
export function readCaseWhole(body: unknown, document: string): CaseWhole {
  const whole = need(body, isRecord, 'body', document);
  let runIndex = 0;
  let triageIndex = 0;
  let protectIndex = 0;
  const runs = each(field(whole, 'runs'), 'runs', (entry) => readRun(entry, `runs[${runIndex++}]`, document), document);
  return {
    ...readListed(whole, 'body', document),
    // The show prints no newest_run key; its runs stand newest first, so the newest check is the first run's.
    newest_run: newestCheck(runs),
    created_at: need(field(whole, 'created_at'), isText, 'created_at', document),
    file: need(field(whole, 'file') ?? null, isTextOrNull, 'file', document),
    protects: each(field(whole, 'protects'), 'protects', (entry) => need(entry, isText, `protects[${protectIndex++}]`, document), document),
    reason: need(field(whole, 'reason') ?? null, isTextOrNull, 'reason', document),
    runs,
    triage: each(field(whole, 'triage'), 'triage', (entry) => readTriage(entry, `triage[${triageIndex++}]`, document), document),
  };
}

/** A case's newest check out of its runs, newest first as the door prints them; null only for a case never run. */
function newestCheck(runs: CaseRun[]): CaseCheck | null {
  const newest = runs[0];
  if (newest === undefined) return null;
  return { at: newest.at, trigger: newest.trigger, word: newest.word, saw: newest.saw };
}

// A nullable key may be left out of the document as well as set to null; both read as null.

function readListed(raw: unknown, at: string, document: string): CaseListed {
  const row = need(raw, isRecord, at, document);
  // The whole body is the case itself, so its fields are named bare rather than under `body.`.
  const under = at === 'body' ? '' : `${at}.`;
  const card = field(row, 'card') ?? null;
  const newest = field(row, 'newest_run') ?? null;
  const writes = field(row, 'writes') ?? null;
  return {
    suite: need(field(row, 'suite'), isText, `${under}suite`, document),
    repo: need(field(row, 'repo'), isText, `${under}repo`, document),
    name: need(field(row, 'name'), isText, `${under}name`, document),
    area: need(field(row, 'area') ?? null, isTextOrNull, `${under}area`, document),
    state: oneOf(field(row, 'state'), CASE_STATES, `${under}state`, document),
    word: oneOf(field(row, 'word'), CASE_WORDS, `${under}word`, document),
    sentence: need(field(row, 'sentence'), isText, `${under}sentence`, document),
    writes: writes === null ? null : oneOf(writes, WRITES_WORDS, `${under}writes`, document),
    feature: need(field(row, 'feature') ?? null, isTextOrNull, `${under}feature`, document),
    epic: need(field(row, 'epic') ?? null, isTextOrNull, `${under}epic`, document),
    card: card === null ? null : readCard(card, `${under}card`, document),
    newest_run: newest === null ? null : readCheck(newest, `${under}newest_run`, document),
  };
}

function readCard(raw: unknown, at: string, document: string): CaseCard {
  const card = need(raw, isRecord, at, document);
  return {
    board: need(field(card, 'board'), isText, `${at}.board`, document),
    card: need(field(card, 'card'), isText, `${at}.card`, document),
    title: need(field(card, 'title'), isText, `${at}.title`, document),
  };
}

function readCheck(raw: unknown, at: string, document: string): CaseCheck {
  const check = need(raw, isRecord, at, document);
  return {
    at: need(field(check, 'at'), isText, `${at}.at`, document),
    trigger: oneOf(field(check, 'trigger'), RUN_TRIGGERS, `${at}.trigger`, document),
    word: oneOf(field(check, 'word'), RUN_WORDS, `${at}.word`, document),
    saw: need(field(check, 'saw') ?? null, isTextOrNull, `${at}.saw`, document),
  };
}

function readRun(raw: unknown, at: string, document: string): CaseRun {
  return {
    ...readCheck(raw, at, document),
    exit_code: need(field(raw, 'exit_code') ?? null, isCountOrNull, `${at}.exit_code`, document),
    duration_ms: need(field(raw, 'duration_ms') ?? null, isCountOrNull, `${at}.duration_ms`, document),
  };
}

function readTriage(raw: unknown, at: string, document: string): CaseTriage {
  const ruling = need(raw, isRecord, at, document);
  const cureWalk = need(field(ruling, 'cure') ?? null, isTextOrNull, `${at}.cure`, document);
  return {
    at: need(field(ruling, 'at'), isText, `${at}.at`, document),
    cause: oneOf(field(ruling, 'cause'), TRIAGE_CAUSES, `${at}.cause`, document),
    note: need(field(ruling, 'note'), isText, `${at}.note`, document),
    by: need(field(ruling, 'by'), isText, `${at}.by`, document),
    cure: cureWalk !== null,
  };
}
