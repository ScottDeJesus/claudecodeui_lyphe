import type { CaseRunTrigger, CaseRunWord, CaseWord } from '@/shared/test-suite-types';
import type { Tone } from '@/shared/types';

/** A case's identity: a name is unique only inside its suite. */
export type CaseKey = { suite: string; name: string };

/** A case's identity as one string: a list's key, and what joins a row to the stats part's regressions. */
export const caseKey = (item: CaseKey): string => item.suite + '/' + item.name;

/** Each run word, in the locale. */
export const RUN_WORD_KEYS: Record<CaseRunWord, string> = {
  held: 'testSuite.run.held',
  broken: 'testSuite.run.broken',
  'cannot-run': 'testSuite.run.cannotRun',
};

/** The tone a run's word wears, the case word's own rule: amber for a run that broke or could not run, the quiet neutral for one that held. */
export const RUN_WORD_TONES: Record<CaseRunWord, Tone> = {
  held: 'neutral',
  broken: 'warn',
  'cannot-run': 'warn',
};

/** What started a run, in the locale. */
export const TRIGGER_KEYS: Record<CaseRunTrigger, string> = {
  nightly: 'testSuite.trigger.nightly',
  rerun: 'testSuite.trigger.rerun',
  build: 'testSuite.trigger.build',
  hand: 'testSuite.trigger.hand',
  written: 'testSuite.trigger.written',
};

/**
 * The tone each case word wears: amber for what broke (a break, a regression, a case that could not run its check),
 * filled, never red; the muted neutral for a case that holds, for one no run has judged and for one still a draft.
 */
const WORD_TONES: Record<CaseWord, Tone> = {
  holding: 'neutral',
  broken: 'warn',
  regressed: 'warn',
  'not run': 'neutral',
  "can't run": 'warn',
  draft: 'neutral',
};

/** The tone a case's word wears: its badge's, and that of whatever else a reader draws by it (the roadmap's "It saw" line). */
export function caseWordTone(word: CaseWord): Tone {
  return WORD_TONES[word];
}
