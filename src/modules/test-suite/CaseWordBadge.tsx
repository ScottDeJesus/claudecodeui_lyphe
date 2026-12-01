import { useTranslation } from 'react-i18next';

import { caseWordTone } from '@/modules/test-suite/suiteWords';
import type { CaseWord } from '@/shared/test-suite-types';
import { Badge } from '@/shared/ui';

/**
 * A CASE'S WORD, AS ITS BADGE. The word is the cases door's own: it is printed here and never derived.
 *
 * WHAT BROKE IS FILLED AMBER, never red: a break, a regression, a case that could not run its check. THE QUIET WORDS
 * ARE HOLLOW: the neutral badge's fill measured 4.46:1 under its muted ink in light, under AA, so the wash goes and a
 * hairline carries the shape (MAN-743: a wash is chosen by measuring it). Not run draws that ring dashed, Verve's mark
 * for a state not yet known, so the quiet words differ in shape as well as in words.
 *
 * Drawn by the roadmap's `FeatureCases` and by this module's rows and sheet.
 */

/** Each case word's badge, in the locale. */
const WORD_KEYS: Record<CaseWord, string> = {
  holding: 'roadmap.cases.word.holding',
  broken: 'roadmap.cases.word.broken',
  regressed: 'roadmap.cases.word.regressed',
  'not run': 'roadmap.cases.word.notRun',
  "can't run": 'roadmap.cases.word.cantRun',
  draft: 'testSuite.word.draft',
};

const NOT_RUN: CaseWord = 'not run';

type CaseWordBadgeProps = {
  /** The word the cases door printed for the case. */
  word: CaseWord;
};

export function CaseWordBadge({ word }: CaseWordBadgeProps) {
  const { t } = useTranslation();
  const tone = caseWordTone(word);
  return (
    <Badge tone={tone} variant={tone === 'warn' ? undefined : 'outline'} className={word === NOT_RUN ? 'border-dashed' : undefined}>
      {t(WORD_KEYS[word])}
    </Badge>
  );
}
