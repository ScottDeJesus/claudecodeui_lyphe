import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { FIELD_ROWS, fieldValue } from '@/modules/proving-views/utils/bulletinCompareModel';
import type { CompareRule } from '@/shared/bulletin-compare-types';
import { Chip, KeyValueList, Rule } from '@/shared/ui';
import { cn } from '@/shared/utils';

const W = 'cerberus.provingViews.bulletinCompare.';

type EntrySideProps = {
  rule: CompareRule;
};

/**
 * Beside the source (a wide panel) the entry keeps its place while the source scrolls, so its fields are still on screen
 * when the reader reaches the bulletin's page; under it (a narrow one) it follows in the flow.
 */
const SIDE = 'flex min-w-0 flex-col gap-4 [@container(min-width:1100px)]:sticky [@container(min-width:1100px)]:top-4';

/**
 * THE ENTRY SIDE of the opened rule: what the machine wrote down from the bulletin. Its fifteen fields in the store's
 * order, the rule's teeth (the deadline type, the window and its basis, the threshold and its unit, the confidence) in
 * the strong ink and the rest quieter, an empty field a faint dash; then the row's two flags as it stands in the store:
 * whether it waits on review and whether it runs.
 *
 * A value wraps and is never cut: a subject or a scope is read whole against the page. Wide, the side stays in view
 * beside the original bulletin.
 *
 * Used by the proving-views module's `CompareScreen`, on the right of the source.
 */
export function EntrySide({ rule }: EntrySideProps) {
  const { t } = useTranslation();
  const headingId = useId();
  const items = FIELD_ROWS.map(({ key, accent }) => {
    const value = fieldValue(key, rule);
    const words = value.kind === 'flag' ? t(W + (value.yes ? 'entry.yes' : 'entry.no')) : value.text;
    const ink = value.kind === 'empty' ? 'text-ink-faint' : accent ? 'font-semibold text-foreground' : 'text-muted-foreground';
    return [t(W + 'entry.fields.' + key), <span key={key} className={cn('[overflow-wrap:anywhere] whitespace-normal', ink)}>{words}</span>] as const;
  });
  return (
    <section aria-labelledby={headingId} className={SIDE}>
      <Rule id={headingId}>{t(W + 'entry.title')}</Rule>
      <KeyValueList items={items} labelWidth="fit" />
      <div className="flex flex-wrap gap-2">
        <Chip size="sm" tone={rule.needs_review ? 'warn' : undefined} selected={rule.needs_review}>
          {t(W + (rule.needs_review ? 'entry.needsReview' : 'entry.reviewed'))}
        </Chip>
        <Chip size="sm" tone={rule.is_active ? 'positive' : undefined} selected={rule.is_active}>
          {t(W + (rule.is_active ? 'entry.active' : 'entry.inactive'))}
        </Chip>
      </div>
    </section>
  );
}
