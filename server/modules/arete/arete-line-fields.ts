import { count, list, record, text, textList, textOrNull, type Fields } from './arete-fields.js';

/**
 * What a file-sweep line's document adds to the picture (`housekeeping show --json`, cmd/housekeeping_show.py): its map's
 * include and exclude, the files each run removed without a card, each ground row's flagged units, the removals themselves and each
 * ticket's lines and struck lines. Each is read only when the document carries it, so a document without them (Arete's own
 * line) reads as it always did. Every number is the dispatcher's, counted at its read.
 */

/** One file a run removed without a card, newest first in the list (at most 50); `restored_at` once it was brought back. */
export type AreteRemoval = {
  id: number;
  run: string;
  project: string;
  unit: string;
  reason: string;
  removed_at: string;
  restored_at: string | null;
};

export function settingsCarried(settings: Fields): { include?: string[]; exclude?: string[] } {
  return {
    ...('include' in settings ? { include: textList(settings['include'], 'settings.include') } : {}),
    ...('exclude' in settings ? { exclude: textList(settings['exclude'], 'settings.exclude') } : {}),
  };
}

export function runCarried(run: Fields, path: string): { removed?: number } {
  return 'removed' in run ? { removed: count(run['removed'], `${path}.removed`) } : {};
}

export function groundCarried(ground: Fields, path: string): { flagged?: number } {
  return 'flagged' in ground ? { flagged: count(ground['flagged'], `${path}.flagged`) } : {};
}

export function ticketCarried(ticket: Fields, path: string): { lines?: number; struck?: number } {
  return {
    ...('lines' in ticket ? { lines: count(ticket['lines'], `${path}.lines`) } : {}),
    ...('struck' in ticket ? { struck: count(ticket['struck'], `${path}.struck`) } : {}),
  };
}

export function pictureCarried(document: Fields): { removed?: AreteRemoval[] } {
  if (!('removed' in document)) return {};
  return { removed: list(document['removed'], 'removed').map((entry, at) => readRemoval(entry, `removed[${at}]`)) };
}

function readRemoval(value: unknown, path: string): AreteRemoval {
  const removal = record(value, path);
  const at = (key: string): string => `${path}.${key}`;
  return {
    id: count(removal['id'], at('id')),
    run: text(removal['run'], at('run')),
    project: text(removal['project'], at('project')),
    unit: text(removal['unit'], at('unit')),
    reason: text(removal['reason'], at('reason')),
    removed_at: text(removal['removed_at'], at('removed_at')),
    restored_at: textOrNull(removal['restored_at'], at('restored_at')),
  };
}
