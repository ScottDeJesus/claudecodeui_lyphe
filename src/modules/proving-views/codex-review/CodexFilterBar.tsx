import { useTranslation } from 'react-i18next';

import { CODEX_RULE_TYPES, type CodexFilterValues } from '@/modules/proving-views/codex-review/codexReviewShapes';
import { Input, Select } from '@/shared/ui';

type CodexFilterBarProps = {
  values: CodexFilterValues;
  /** The loss families the queue itself holds, sorted. The Select offers "All loss families" and then these. */
  lossFamilies: string[];
  /** No list stands to filter (the first read is out): the three keep their place and take no input. */
  disabled: boolean;
  onWords: (next: string) => void;
  onRuleType: (next: string) => void;
  onLossFamily: (next: string) => void;
};

/**
 * The three filters of the Codex review screen, in the standalone page's order: the words (matched case-blind over a
 * rule's trigger and implied fields, its reason, its source, the operator's sentence and "satisfied by"), the rule type
 * and the loss family. On a phone the words take the first row and the two Selects stand side by side on the second; at a desk the three
 * stand on one row, the words taking the room that is left.
 *
 * Used by `CodexReviewScreen`.
 */
export function CodexFilterBar({ values, lossFamilies, disabled, onWords, onRuleType, onLossFamily }: CodexFilterBarProps) {
  const { t } = useTranslation();
  const allTypes = t('cerberus.provingViews.codexReview.filters.allRuleTypes');
  const allFamilies = t('cerberus.provingViews.codexReview.filters.allLossFamilies');
  return (
    <div role="search" aria-label={t('cerberus.provingViews.codexReview.filters.label')} className="flex flex-wrap items-center gap-2">
      <div className="min-w-0 flex-[1_1_260px]">
        <Input
          type="search"
          autoComplete="off"
          className="h-12 finger:h-12 max-md:text-base"
          value={values.words}
          placeholder={t('cerberus.provingViews.codexReview.filters.wordsPlaceholder')}
          aria-label={t('cerberus.provingViews.codexReview.filters.words')}
          disabled={disabled}
          onChange={(event) => onWords(event.target.value)}
        />
      </div>
      <div className="min-w-0">
        <Select
          ariaLabel={t('cerberus.provingViews.codexReview.filters.ruleType')}
          placeholder={allTypes}
          options={[{ value: '', label: allTypes }, ...CODEX_RULE_TYPES.map((type) => ({ value: type, label: type }))]}
          value={values.ruleType}
          disabled={disabled}
          onChange={onRuleType}
        />
      </div>
      <div className="min-w-0">
        <Select
          ariaLabel={t('cerberus.provingViews.codexReview.filters.lossFamily')}
          placeholder={allFamilies}
          options={[{ value: '', label: allFamilies }, ...lossFamilies.map((family) => ({ value: family, label: family }))]}
          value={values.lossFamily}
          disabled={disabled}
          onChange={onLossFamily}
        />
      </div>
    </div>
  );
}
