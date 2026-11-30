//----------------- HOOK MANIFEST READER ------------
// The Rules screen's reader of the hook wiring: ~/.claude/hooks/HOOKS.toml, one row per registration, events and rows in the
// manifest's order. It ONLY reads: the manifest is written by scripts/wire-hook alone ("do not edit", its first line), so no verb
// here changes it and the screen offers no Remove for a hook.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import TOML from '@iarna/toml';

import type { HookEvent, HookRow } from '@/shared/rules-types.js';

// A docstring sits in a file's opening lines; 4 kB holds it for every hook in the house without reading whole files.
const DOCSTRING_HEAD_BYTES = 4096;
const DOCSTRING_OPENER = /^[rRuU]?("""|''')(.*)$/;
// The file is gone, unreadable or not a file: the row simply has no summary.
const UNREADABLE_CODES = new Set(['ENOENT', 'EACCES', 'EISDIR', 'ENOTDIR']);

/** Every event of the hook manifest with its registrations, in the manifest's order. */
export function readHookRows(): HookEvent[] {
  const manifestPath = path.join(os.homedir(), '.claude', 'hooks', 'HOOKS.toml');
  const manifestDir = path.dirname(manifestPath);
  const manifest = TOML.parse(fs.readFileSync(manifestPath, 'utf8'));
  const events = manifest.event;
  if (!Array.isArray(events)) throw new Error(`${manifestPath} has no [[event]] tables`);
  const summaries = new Map<string, string | null>();
  return events.map((event, index) => {
    if (!isRecord(event) || typeof event.name !== 'string') throw new Error(`${manifestPath}: event ${index + 1} has no name`);
    const name = event.name;
    const rows = Array.isArray(event.row) ? event.row : [];
    return { name, rows: rows.map((row) => toHookRow(row, name, manifestDir, summaries)) };
  });
}

function toHookRow(row: unknown, eventName: string, manifestDir: string, summaries: Map<string, string | null>): HookRow {
  if (!isRecord(row) || typeof row.command !== 'string') throw new Error(`HOOKS.toml: a row of ${eventName} has no command`);
  const hookFile = findHookFile(row.command, manifestDir);
  return {
    command: row.command,
    hook: hookFile === null ? row.command : path.relative(manifestDir, hookFile),
    matcher: typeof row.matcher === 'string' ? row.matcher : null,
    timeout: typeof row.timeout === 'number' ? row.timeout : null,
    summary: hookFile === null ? null : summaryOf(hookFile, summaries),
  };
}

// The first word of the command that is a path inside the manifest's folder. A word under a hidden folder there is an interpreter
// (hooks/.venv/bin/python before the hook it runs), never the hook, so it is skipped like python3 is.
function findHookFile(command: string, manifestDir: string): string | null {
  for (const word of command.trim().split(/\s+/)) {
    const expanded = word.startsWith('~/') ? path.join(os.homedir(), word.slice(2)) : word;
    if (!path.isAbsolute(expanded)) continue;
    const relative = path.relative(manifestDir, path.normalize(expanded));
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) continue;
    if (relative.split(path.sep).some((segment) => segment.startsWith('.'))) continue;
    return path.normalize(expanded);
  }
  return null;
}

function summaryOf(hookFile: string, summaries: Map<string, string | null>): string | null {
  const known = summaries.get(hookFile);
  if (known !== undefined) return known;
  const summary = path.extname(hookFile) === '.py' ? readDocstringFirstLine(hookFile) : null;
  summaries.set(hookFile, summary);
  return summary;
}

function readDocstringFirstLine(filePath: string): string | null {
  const head = readHead(filePath);
  if (head === null) return null;
  const lines = head.split('\n');
  const start = lines.findIndex((line) => line.trim() !== '' && !line.trimStart().startsWith('#'));
  const opener = start === -1 ? null : DOCSTRING_OPENER.exec(lines[start].trim());
  if (opener === null) return null;
  const quote = opener[1];
  const docLines = [opener[2], ...lines.slice(start + 1)];
  for (const line of docLines) {
    const closeAt = line.indexOf(quote);
    const text = (closeAt === -1 ? line : line.slice(0, closeAt)).trim();
    if (text) return text;
    if (closeAt !== -1) return null;
  }
  return null;
}

function readHead(filePath: string): string | null {
  let descriptor: number;
  try {
    descriptor = fs.openSync(filePath, 'r');
  } catch (error) {
    if (isUnreadable(error)) return null;
    throw error;
  }
  try {
    const buffer = Buffer.alloc(DOCSTRING_HEAD_BYTES);
    const bytesRead = fs.readSync(descriptor, buffer, 0, DOCSTRING_HEAD_BYTES, 0);
    return buffer.subarray(0, bytesRead).toString('utf8');
  } catch (error) {
    if (isUnreadable(error)) return null;
    throw error;
  } finally {
    fs.closeSync(descriptor);
  }
}

function isUnreadable(error: unknown): boolean {
  return error instanceof Error && 'code' in error && typeof error.code === 'string' && UNREADABLE_CODES.has(error.code);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
