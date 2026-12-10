import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { count } from '@/modules/proving-views/shadow-scoreboard/scoreboardShapes';
import type { LayerRow, LayersShape } from '@/modules/proving-views/shadow-scoreboard/scoreboardShapes';
import type { DataTableColumn } from '@/shared/types';
import { DataTable, ShareBar } from '@/shared/ui';

type RateProps = {
  figure: string;
  /** The same rate as a length, for a share of the whole (lines, dollars); left off for a rate that is not a share. */
  share?: number;
  /** What the rate is a rate of ("56,890 of 182,340"): 90% of 4 lines and 90% of 4,000 are not the same claim. */
  of: string;
};

/** A rate with what it is a rate of under it: every rate on this table carries its own denominator. */
function Rate({ figure, share, of }: RateProps) {
  return (
    <span className="flex flex-col items-end gap-0.5">
      <span>{figure}</span>
      {share !== undefined && <span className="block w-20"><ShareBar share={share} /></span>}
      <span className="text-xs text-muted-foreground">{of}</span>
    </span>
  );
}

/**
 * WHERE THE MACHINE'S LINES COME FROM: the machine is more than one estimate writer sharing one output, and this table says
 * how much each wrote and how often each was right. A row a writer, named in the owner's words with one line saying what it
 * is; its share of the lines and of the dollars as a figure over a `ShareBar`; every rate with its own count under it.
 *
 * Under the table: how the rates are counted, how many lines carry a measured quantity, why code-required lines show no row
 * when they are held out, and how the frozen carrier and loss-type baseline served the scored estimates. It reads neither
 * switch: the attribution is of the whole corpus on the current model.
 *
 * Used by the proving-views module's `ScoreboardScreen`, above the work-type table.
 */
export function ScoreboardLayers({ layers }: { layers: LayersShape }) {
  const { t } = useTranslation();
  const headingId = useId();
  const title = t('cerberus.provingViews.shadowScoreboard.layers.title');
  const columns: DataTableColumn<LayerRow>[] = [
    {
      key: 'source',
      label: t('cerberus.provingViews.shadowScoreboard.layers.columns.source'),
      render: (row) => (
        <span className="flex min-w-36 max-w-38 flex-col whitespace-normal @min-[40rem]:max-w-84">
          <span className="font-semibold text-foreground">{t('cerberus.provingViews.shadowScoreboard.job.sources.' + row.layer, { defaultValue: row.layer })}</span>
          <span className="text-xs leading-snug text-muted-foreground">{t('cerberus.provingViews.shadowScoreboard.layers.notes.' + row.layer, { defaultValue: '' })}</span>
        </span>
      ),
    },
    {
      key: 'lineShare',
      label: t('cerberus.provingViews.shadowScoreboard.layers.columns.lineShare'),
      align: 'end',
      render: (row) => (
        <Rate figure={row.lineShare.percent} share={row.lineShare.share} of={layers.totalLines === null ? t('cerberus.provingViews.shadowScoreboard.layers.linesOnly', { lines: count(row.lines) }) : t('cerberus.provingViews.shadowScoreboard.layers.ofLines', { lines: count(row.lines), total: count(layers.totalLines) })} />
      ),
    },
    {
      key: 'had',
      label: t('cerberus.provingViews.shadowScoreboard.layers.columns.had'),
      align: 'end',
      render: (row) => <Rate figure={row.had.percent} of={t('cerberus.provingViews.shadowScoreboard.layers.matchedOf', { matched: count(row.had.matched), lines: count(row.lines) })} />,
    },
    {
      key: 'quantity',
      label: t('cerberus.provingViews.shadowScoreboard.layers.columns.quantity'),
      align: 'end',
      render: (row) => (
        <Rate
          figure={row.quantity.percent}
          of={row.quantity.comparable > 0 ? t('cerberus.provingViews.shadowScoreboard.layers.comparable', { n: count(row.quantity.comparable) }) : t('cerberus.provingViews.shadowScoreboard.layers.noneComparable')}
        />
      ),
    },
    {
      key: 'dollars',
      label: t('cerberus.provingViews.shadowScoreboard.layers.columns.dollars'),
      align: 'end',
      render: (row) => (
        <Rate
          figure={row.dollars.percent}
          share={row.dollars.share}
          of={layers.totalDollars === null ? row.dollars.amount : t('cerberus.provingViews.shadowScoreboard.layers.dollarsOf', { amount: row.dollars.amount, total: layers.totalDollars })}
        />
      ),
    },
    { key: 'estimates', label: t('cerberus.provingViews.shadowScoreboard.layers.columns.estimates'), align: 'end', render: (row) => count(row.estimates) },
  ];

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3" data-scoreboard="layers">
      <h3 id={headingId} className="text-[15px] leading-snug font-semibold text-foreground">{title}</h3>
      <DataTable rows={layers.rows} columns={columns} rowKey={(row) => row.layer} label={title} />
      <p className="text-xs text-muted-foreground @min-[1164px]:hidden" data-scoreboard="sideways">{t('cerberus.provingViews.shadowScoreboard.sideways')}</p>
      <div className="flex flex-col gap-2 text-[13px] leading-relaxed text-muted-foreground">
        <p>{t('cerberus.provingViews.shadowScoreboard.layers.rates')}</p>
        {layers.measuredLines > 0 && <p>{t('cerberus.provingViews.shadowScoreboard.layers.measured', { n: count(layers.measuredLines) })}</p>}
        {layers.heldOut && <p>{t('cerberus.provingViews.shadowScoreboard.layers.heldOut')}</p>}
        {layers.pin !== null && (
          <p>
            {t(layers.pin.miss > 0 ? 'cerberus.provingViews.shadowScoreboard.layers.pinMissed' : 'cerberus.provingViews.shadowScoreboard.layers.pinClean', { hit: count(layers.pin.hit), scored: count(layers.pin.scored), miss: count(layers.pin.miss) })}
            {layers.pin.unpinned > 0 && ' ' + t('cerberus.provingViews.shadowScoreboard.layers.pinUnpinned', { n: count(layers.pin.unpinned) })}
          </p>
        )}
      </div>
    </section>
  );
}
