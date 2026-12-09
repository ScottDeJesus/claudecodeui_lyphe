import { lazy, useState, type ComponentType, type LazyExoticComponent } from 'react';
import { useTranslation } from 'react-i18next';

import { SegmentedControl, ViewBoundary } from '@/shared/ui';

type ProvingViewId = 'bulletin-compare' | 'codex-review' | 'shadow-scoreboard';

type ProvingViewRow = {
  id: ProvingViewId;
  /** The view's name, as its segment of the switch and its boundary word it. */
  labelKey: string;
  /** The view's root: its own chunk, taking no props, reading for itself. */
  View: LazyExoticComponent<ComponentType>;
};

/**
 * THE FACE'S VIEWS, in the order the switch draws them: Bulletin compare, Codex review, Shadow scoreboard. A view enters the
 * screen by its row here and by nothing else, the moment it is ready, and leaves by losing its row.
 */
const PROVING_VIEWS: ProvingViewRow[] = [
  { id: 'bulletin-compare', labelKey: 'cerberus.provingViews.bulletinCompare.title', View: lazy(() => import('@/modules/proving-views/bulletin-compare/BulletinCompareView').then((m) => ({ default: m.BulletinCompareView }))) },
  { id: 'codex-review', labelKey: 'cerberus.provingViews.codexReview.title', View: lazy(() => import('@/modules/proving-views/codex-review/CodexReviewView').then((m) => ({ default: m.CodexReviewView }))) },
  { id: 'shadow-scoreboard', labelKey: 'cerberus.provingViews.shadowScoreboard.label', View: lazy(() => import('@/modules/proving-views/shadow-scoreboard/ShadowScoreboardView').then((m) => ({ default: m.ShadowScoreboardView }))) },
];

/**
 * THE PROVING FACE: the temporary checks the operator runs on the machine's own work, one view at a time. With one view
 * standing it draws that view alone; with two or more, a switch above them. A view mounts the first time it is chosen and
 * stays mounted, hidden, so what a person left in one (a picked carrier, an open rule, a filter) is there when they come back.
 * Each view stands in its own `ViewBoundary`: a chunk that cannot load is that view's message and never the face's.
 *
 * The gutter is each view's own (as the boundary's banner carries its own); the switch carries the same one.
 *
 * Used by the cerberus module's `CerberusPanel`, through this module's barrel.
 */
export function ProvingViews() {
  const { t } = useTranslation();
  // The view the face shows: the first row's at first. Null only while no row stands, and then the face draws nothing.
  const [chosen, setChosen] = useState<ProvingViewId | null>(PROVING_VIEWS.length > 0 ? PROVING_VIEWS[0].id : null);
  // The views shown at least once: a view is added as it is first chosen and never removed, and only these are mounted.
  const [shownOnce, setShownOnce] = useState<ReadonlySet<ProvingViewId>>(() => new Set(chosen === null ? [] : [chosen]));

  function choose(id: ProvingViewId) {
    setChosen(id);
    setShownOnce((held) => (held.has(id) ? held : new Set([...held, id])));
  }

  if (chosen === null) return null;
  return (
    <div className="flex min-w-0 flex-col">
      {PROVING_VIEWS.length > 1 && (
        <div className="px-[clamp(16px,4cqi,32px)] pt-5">
          <SegmentedControl
            label={t('cerberus.provingViews.switch')}
            options={PROVING_VIEWS.map((row) => ({ value: row.id, label: t(row.labelKey) }))}
            value={chosen}
            onChange={choose}
          />
        </div>
      )}
      {PROVING_VIEWS.map((row) => shownOnce.has(row.id) && (
        <div key={row.id} hidden={chosen !== row.id}>
          <ViewBoundary view={t(row.labelKey)}>
            <row.View />
          </ViewBoundary>
        </div>
      ))}
    </div>
  );
}
