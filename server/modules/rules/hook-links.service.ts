//----------------- HOOK TO RULE LINKS ------------
// Which stated rule each hook enforces, read from ~/.claude/hooks/HOOK_RULES.toml (kept by hand beside HOOKS.toml, which
// scripts/wire-hook rewrites whole) and resolved against the shelves and the doc store as they stand. A name that no longer
// resolves is kept and answered as a broken link, never dropped. It only reads: no verb here writes either file.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import TOML from '@iarna/toml';

import type { DocstoreRule, HookLinks, HookListEntry, HookRuleLink, RuleSourceId, WrittenRuleSource } from '@/shared/rules-types.js';

import { listDocstoreRules } from './docstore-rules.service.js';
import { readWrittenRules, RULE_SOURCE_IDS } from './written-rules.service.js';

/** A written rule as the link file names it: by shelf and title, never by a line that moves. */
type WrittenRuleName = { source: RuleSourceId; title: string };

/** One [[hook]] of the link file as written, its list (when it names one) already read. The stale-link case reads these too. */
export type HookLinkEntry = {
  hook: string;
  written: WrittenRuleName[];
  docstore: string[];
  list: HookListEntry[] | null;
  listError: string | null;
};

/** A held list that cannot be read as its hook's row says: shown on that hook, never a fault of the whole link file. */
class HeldListFault extends Error {}

// The file is not there: no hook names a rule yet, which is an answer, not a fault.
const MISSING_CODES = new Set(['ENOENT', 'ENOTDIR']);

/** Every hook the link file names, its rules resolved: what the Rules screen's three faces draw their marks and links from. */
export async function readHookLinks(): Promise<HookLinks[]> {
  const entries = readHookLinkFile(path.join(os.homedir(), '.claude', 'hooks', 'HOOK_RULES.toml'));
  return resolveHookLinks(entries, readWrittenRules(), await listDocstoreRules());
}

/** The link file at filePath, row by row. A row that is not the documented shape throws, naming the file and the row. */
export function readHookLinkFile(filePath: string): HookLinkEntry[] {
  const text = readTextOrNull(filePath);
  if (text === null) return [];
  const hooks = TOML.parse(text).hook;
  if (hooks === undefined) return [];
  if (!Array.isArray(hooks)) throw new Error(filePath + ': "hook" is not a list of [[hook]] tables');
  const folder = path.resolve(path.dirname(filePath));
  return hooks.map((row: unknown, index: number) => toEntry(row, filePath + ': hook ' + (index + 1), folder));
}

/** entries resolved against the shelves and the store as given: a written name finds its rule by shelf and title, a token its row. */
export function resolveHookLinks(entries: HookLinkEntry[], written: WrittenRuleSource[], docstore: DocstoreRule[]): HookLinks[] {
  const storeTitles = new Map(docstore.map((row) => [row.token, row.title]));
  return entries.map((entry) => ({
    hook: entry.hook,
    rules: [
      ...entry.written.map((name): HookRuleLink => ({ kind: 'written', ...name, ruleId: writtenRuleId(written, name) })),
      ...entry.docstore.map((token): HookRuleLink => ({ kind: 'docstore', token, title: storeTitles.get(token) ?? null })),
    ],
    list: entry.list,
    listError: entry.listError,
  }));
}

function writtenRuleId(sources: WrittenRuleSource[], name: WrittenRuleName): string | null {
  const shelf = sources.find((source) => source.id === name.source);
  return shelf?.rules.find((rule) => rule.title === name.title)?.id ?? null;
}

function toEntry(row: unknown, where: string, folder: string): HookLinkEntry {
  if (!isRecord(row) || !isText(row.file)) throw new Error(where + ' names no file');
  return {
    hook: row.file,
    written: listOf(row.written, where + ': written').map((name) => toWrittenName(name, where)),
    docstore: listOf(row.docstore, where + ': docstore').map((token) => {
      if (!isText(token)) throw new Error(where + ': a docstore name is not a token');
      return token;
    }),
    ...(row.list === undefined ? { list: null, listError: null } : readListOrFault(row.list, where, folder)),
  };
}

// One hook's list that cannot be read leaves every other link standing: its sentence rides on that hook alone.
function readListOrFault(spec: unknown, where: string, folder: string): { list: HookListEntry[] | null; listError: string | null } {
  try {
    return { list: readHeldList(spec, where, folder), listError: null };
  } catch (error) {
    if (error instanceof HeldListFault) return { list: null, listError: error.message };
    throw error;
  }
}

function listOf(value: unknown, where: string): unknown[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(where + ' is not a list');
  return value;
}

function toWrittenName(name: unknown, where: string): WrittenRuleName {
  if (!isRecord(name) || !isText(name.shelf) || !isText(name.title)) throw new Error(where + ': a written rule needs a shelf and a title');
  const shelf = name.shelf;
  const source = RULE_SOURCE_IDS.find((id) => id === shelf);
  if (source === undefined) throw new Error(where + ': there is no shelf "' + shelf + '"');
  return { source, title: name.title };
}

// The operator-owned list a hook holds: a TOML beside the link file, one [[table]] row per entry. Only a file in that same folder
// is read, so the link file cannot point the server at any other file on the box.
function readHeldList(spec: unknown, where: string, folder: string): HookListEntry[] {
  if (!isRecord(spec)) throw new HeldListFault(where + ': list is not a table');
  const { file, table, entry, instead } = spec;
  if (!isText(file) || !isText(table) || !isText(entry) || !isText(instead)) {
    throw new HeldListFault(where + ': list needs file, table, entry and instead');
  }
  const listPath = path.resolve(folder, file);
  if (path.dirname(listPath) !== folder) throw new HeldListFault(where + ': the list file ' + file + ' is not beside the link file');
  const rows = parseListFile(listPath)[table];
  if (!Array.isArray(rows)) throw new HeldListFault(listPath + ' has no [[' + table + ']] tables');
  const entryField: string = entry;
  const insteadField: string = instead;
  return rows.map((row: unknown, index: number) => {
    const at = listPath + ': ' + table + ' ' + (index + 1);
    if (!isRecord(row)) throw new HeldListFault(at + ' is not a table');
    const named = row[entryField];
    if (!isText(named)) throw new HeldListFault(at + ' has no ' + entryField);
    // A missing field is a misnamed one, never "nothing replaces it": the list says that with an empty string.
    if (!(insteadField in row)) throw new HeldListFault(at + ' has no ' + insteadField);
    const said = row[insteadField];
    if (typeof said !== 'string') throw new HeldListFault(at + ': ' + insteadField + ' is not text');
    return { entry: named, instead: said === '' ? null : said };
  });
}

function parseListFile(listPath: string): Record<string, unknown> {
  try {
    return TOML.parse(fs.readFileSync(listPath, 'utf8'));
  } catch (error) {
    // Whatever kept the list from being read (gone, unreadable, not TOML) is its hook's fault, carried with its cause.
    throw new HeldListFault(listPath + ' could not be read: ' + (error instanceof Error ? error.message : String(error)), { cause: error });
  }
}

function readTextOrNull(filePath: string): string | null {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && typeof error.code === 'string' && MISSING_CODES.has(error.code)) return null;
    throw error;
  }
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
