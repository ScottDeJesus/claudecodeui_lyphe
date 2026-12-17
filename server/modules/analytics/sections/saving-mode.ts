import type { SavingModeAnalytics } from '@/shared/saving-mode-types.js';

import { answerReader, isRecord } from './answer.js';
import { runVerbForJson } from './verb.js';
import type { VerbWords } from './verb.js';

const SAVING_MODE_WORDS: VerbWords = { verb: 'saving-mode', command: 'saving-mode' };
const read = answerReader(SAVING_MODE_WORDS.command);

/**
 * The Usage-saving mode section's reader: `saving-mode --days N` (~/.claude/scripts/saving-mode, which reads the dispatcher's
 * store, the chain records and the launch records and calls no model) through `verb.ts`. Builds the counts key by key and carries
 * the rows of `bands`, `kinds`, `gates` and `builds` as printed; computes nothing.
 */
export function createSavingModeReader(bin: string): (days: number) => Promise<SavingModeAnalytics> {
  return async (days) => narrowAnswer(await runVerbForJson(bin, ['--days', String(days)], SAVING_MODE_WORDS));
}

function narrowAnswer(answer: unknown): SavingModeAnalytics {
  if (!isRecord(answer)) throw new Error('saving-mode answered something other than one JSON object');
  const leftOut = read.recordAt(answer, 'left_out');
  const launches = read.recordAt(answer, 'launches');
  return {
    days: read.numberAt(answer, 'days'),
    generated_at: read.numberAt(answer, 'generated_at'),
    since: read.numberAt(answer, 'since'),
    records_from: read.numberOrNullAt(answer, 'records_from'),
    bands: read.rowsAt(answer, 'bands'),
    left_out: {
      no_record: read.numberAt(leftOut, 'no_record'),
      other_provider: read.numberAt(leftOut, 'other_provider'),
      unreadable: read.numberAt(leftOut, 'unreadable'),
    },
    launches: { tally: read.numberAt(launches, 'tally'), priced: read.numberAt(launches, 'priced') },
    kinds: read.rowsAt(answer, 'kinds'),
    gates: read.rowsAt(answer, 'gates'),
    builds: read.rowsAt(answer, 'builds'),
  };
}
