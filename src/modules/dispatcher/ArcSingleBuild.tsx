import { useTranslation } from 'react-i18next';

import type { DispatcherArc, DispatcherSingleFeature } from '@/shared/types';

/** The status words of a feature that is not moving, and the plain word for each; any other status draws nothing beside the title. */
const NOT_MOVING_WORDS: Record<string, string> = { paused: 'dispatcher.singleBuild.paused', stalled: 'dispatcher.singleBuild.stalled' };

/**
 * Used by the dispatcher module's `DispatchArcDeck`, under the deck's controls: where an epic's one-session builds stand after
 * "Build in one session" (`arc.single_build`, derived by the dispatcher at every read). One line each, in plain words and by feature title:
 * which feature is building now, which are next (they wait on nothing and start as soon as a place is free), which wait and for what (a
 * feature that is paused or stopped says so, since it holds the features after it), and which the press left as they were and why.
 * The head says how they run: one at a time at width 1, up to that many at a time above it.
 *
 * It draws nothing while the epic has no one-session feature to say. Handles: `data-dispatch-arc-single-build` on the block and
 * `data-single-build-group` (`building`, `next`, `waiting`, `left`) on each line.
 */
export function ArcSingleBuild({ arc }: { arc: DispatcherArc }) {
  const { t } = useTranslation();
  const build = arc.single_build;
  if (build === null || build.building.length + build.next.length + build.waiting.length + build.left.length === 0) return null;

  const named = (feature: DispatcherSingleFeature): string => {
    const key = NOT_MOVING_WORDS[feature.status];
    return key === undefined ? feature.title : `${feature.title} (${t(key)})`;
  };
  const order = build.width > 1 ? t('dispatcher.singleBuild.orderMany', { count: build.width }) : t('dispatcher.singleBuild.orderOne');

  return (
    <section data-dispatch-arc-single-build className="mt-2 min-w-0 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs">
      <p className="font-medium text-foreground">{t('dispatcher.singleBuild.head')} <span className="font-normal text-muted-foreground">· {order}</span></p>
      <dl className="mt-1 grid min-w-0 gap-x-3 gap-y-1 sm:grid-cols-[max-content_minmax(0,1fr)]">
        {build.building.length > 0 && (
          <Group id="building" label={t('dispatcher.singleBuild.building')} lines={build.building.map(named)} />
        )}
        {build.next.length > 0 && (
          <Group id="next" label={t('dispatcher.singleBuild.next')} lines={build.next.map(named)} />
        )}
        {build.waiting.length > 0 && (
          <Group id="waiting" label={t('dispatcher.singleBuild.waiting')}
            lines={build.waiting.map((feature) => t('dispatcher.singleBuild.waitsFor', { title: named(feature), names: feature.on.map(named).join(', ') }))} />
        )}
        {build.left.length > 0 && (
          <Group id="left" label={t('dispatcher.singleBuild.left')} lines={build.left.map((feature) => `${feature.title} — ${feature.why}`)} />
        )}
      </dl>
    </section>
  );
}

/** One labelled group of lines: the label on its own line on a phone, beside its lines from a tablet up. */
function Group({ id, label, lines }: { id: string; label: string; lines: string[] }) {
  return (
    <div className="contents" data-single-build-group={id}>
      <dt className="font-medium text-foreground">{label}</dt>
      <dd className="min-w-0 text-muted-foreground">
        <ul className="space-y-0.5">
          {lines.map((line) => <li key={line} className="break-words">{line}</li>)}
        </ul>
      </dd>
    </div>
  );
}
