import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { clockOf, epochOf } from '@/modules/dispatcher/dispatcherState';
import { FaceTrigger } from '@/modules/dispatcher/FaceTrigger';
import { Badge, Button, Collapsible, CollapsibleContent } from '@/shared/ui';
import type { DispatcherDecided, DispatcherDecidedBy, DispatcherPlan } from '@/shared/types';
import { cn } from '@/shared/utils';

/**
 * WHAT WAS DECIDED IN THE OPERATOR'S PLACE on one feature since he accepted it. A walk never stops to
 * ask: the builder takes the default he can undo, a rule or the designer settles a dispute, and this
 * list is where the operator reads each of those choices afterwards, with the way to reverse it beside it.
 *
 * THE TWO STATES:
 * - no decided row: nothing is drawn, which is most cards, so the face stays as quiet as it was;
 * - decided rows: one fold, "Decided for you" with its count, in the face's own trigger. It starts
 *   OPEN when a row is newer than the operator's last look at this plan's list and closed otherwise,
 *   and a newer row wears "new" (as the trigger does, with their count, so a closed fold still says it).
 *   The trigger's title never breaks.
 *
 * A ROW READS IN THE ORDER THE QUESTION WAS ANSWERED: who decided, when and for which task (the
 * title drops to a line of its own where the row is too narrow to hold it beside them), what was left
 * open, what was chosen, why, and how to undo it. The choice is the row's answer, so it is the one
 * line set in the card's body size and ink; the rest is the small muted line the card's captions use.
 * Newest first, five to an opened fold, so opening it costs about a screen and a half of a phone and
 * never the whole history; the rest stand behind one press, "Show N earlier", which raises the count
 * of rows drawn. Every line wraps, a long path breaks inside its word, and nothing here is cut with
 * an ellipsis: a choice half read is not read.
 * On a wide card the list keeps a reading measure instead of running the card's whole width.
 *
 * COLOUR SAYS A STATE AND NEVER WHO: the three deciders wear the same neutral badge and are told
 * apart by their word; "new" is info, and nothing here is red.
 *
 * EVERY STRING REACHES THE DOM AS A TEXT NODE: a task's title, a choice and a reason are free text
 * souls wrote. The rows are mounted only while the fold is open, as the task list's are.
 *
 * Used by `PlanFace`, above its events fold.
 */

/** How many decided rows an opened fold draws until "Show N earlier" is pressed: the newest, newest first. A row is about 250px at phone width, so five is a screen and a half; the rest wait behind "Show N earlier". */
const ROW_LIMIT = 5;

/** The last look of an operator who has never opened this plan's list: every row is newer than it. */
const NEVER_LOOKED = 0;
/** Where this browser keeps a plan's last look, one key a plan: the prefix and the plan's name. */
const LAST_LOOK_KEY_PREFIX = 'dispatcher.decided.lastLook:';
/** What a plan from a dispatcher build older than the keys reads as. The client is served live (HMR) and may meet a server whose reader predates them, so an absent key draws nothing rather than throwing. */
const NO_DECIDED: readonly DispatcherDecided[] = [];

/** Every word the list says, read through the locale under `dispatcher.decided.*`. */
function copyOf(t: ReturnType<typeof useTranslation>['t']) {
  return {
    title: t('dispatcher.decided.title'),
    fresh: t('dispatcher.decided.fresh'),
    freshCount: (count: number) => t('dispatcher.decided.freshCount', { count }),
    by: {
      builder: t('dispatcher.decided.by.builder'),
      designer: t('dispatcher.decided.by.designer'),
      rule: t('dispatcher.decided.by.rule'),
    } as Readonly<Record<DispatcherDecidedBy, string>>,
    wholeFeature: t('dispatcher.decided.wholeFeature'),
    what: t('dispatcher.decided.what'),
    choice: t('dispatcher.decided.choice'),
    why: t('dispatcher.decided.why'),
    undo: t('dispatcher.decided.undo'),
    earlier: (count: number) => t('dispatcher.decided.earlier', { count }),
  };
}


/** Whether a row was decided after the operator last looked at this plan's list. */
function isFresh(row: DispatcherDecided, lastLook: number): boolean {
  return (epochOf(row.at) ?? 0) > lastLook;
}

export function PlanDecided({ plan }: { plan: DispatcherPlan }) {
  const { t } = useTranslation();
  const COPY = copyOf(t);
  const rows = plan.decided ?? NO_DECIDED;
  // Read once, when the card is drawn: a row stays "new" for as long as the operator is reading it.
  const [lastLook] = useState(() => lastLookOf(plan.name));
  const fresh = rows.filter((row) => isFresh(row, lastLook)).length;
  const [open, setOpen] = useState(fresh > 0);
  // Folding the list either way is the look. The newest row's own stamp is kept, never this browser's clock, so a skewed clock cannot hide a row.
  const onOpenChange = (next: boolean) => {
    rememberLook(plan.name, rows);
    setOpen(next);
  };
  const [shownCount, setShownCount] = useState(ROW_LIMIT);
  // "Show N earlier" names every row still behind it, so the press draws them all.
  const onShowEarlier = () => setShownCount(rows.length);

  if (rows.length === 0) return null;
  const shown = rows.slice(-shownCount).reverse();
  const earlier = rows.length - shown.length;

  return (
    <div className="flex min-w-0 flex-col gap-2" data-plan-decided={plan.name}>
      {rows.length > 0 && (
        <Collapsible open={open} onOpenChange={onOpenChange} className="min-w-0" data-decided-fold>
          <FaceTrigger>
            <span className="whitespace-nowrap">{COPY.title} · {rows.length}</span>
            {fresh > 0 && <Badge as="span" tone="info" className="ml-1 flex-none" data-decided-fresh>{COPY.freshCount(fresh)}</Badge>}
          </FaceTrigger>
          <CollapsibleContent className="min-w-0">
            {open && (
              <ul className="flex min-w-0 max-w-3xl flex-col divide-y divide-border" aria-label={COPY.title}>
                {shown.map((row) => (
                  <li key={row.id} className="flex min-w-0 flex-col gap-1.5 px-2 py-2.5" data-decided-row={row.id} data-decided-by={row.by}>
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <Badge as="span" tone="neutral" className="flex-none">{COPY.by[row.by]}</Badge>
                      {isFresh(row, lastLook) && <Badge as="span" tone="info" className="flex-none">{COPY.fresh}</Badge>}
                      <span className="flex-none font-mono text-xs text-muted-foreground">{clockOf(row.at)}</span>
                      <span className="min-w-0 flex-1 basis-48 break-words text-xs">{row.task ?? COPY.wholeFeature}</span>
                    </div>
                    <dl className="flex min-w-0 flex-col gap-1">
                      <Said label={COPY.what}>{row.what}</Said>
                      <Said label={COPY.choice} answer>{row.choice}</Said>
                      <Said label={COPY.why}>{row.why}</Said>
                      <Said label={COPY.undo}>{row.undo}</Said>
                    </dl>
                  </li>
                ))}
                {earlier > 0 && (
                  <li className="px-0.5 py-1" data-decided-earlier>
                    <Button type="button" variant="ghost" size="sm" className="text-xs finger:min-h-11" onClick={onShowEarlier}>{COPY.earlier(earlier)}</Button>
                  </li>
                )}
              </ul>
            )}
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}

/** One labelled line of a decided row. The `answer` line is what was chosen: the row's one line in the body size and ink. */
function Said({ label, answer = false, children }: { label: string; answer?: boolean; children: string }) {
  return (
    <div className={cn('min-w-0 break-words', answer ? 'text-sm leading-snug' : 'text-xs text-muted-foreground')}>
      <dt className={cn('inline font-medium', answer && 'text-muted-foreground')}>{label}: </dt>
      <dd className="inline">{children}</dd>
    </div>
  );
}

/** The stamp of the newest row this plan's list was last folded over, or NEVER_LOOKED. Blocked storage or a stored value that is not a number reads as never looked, so every row shows as new: the list errs toward being read. */
function lastLookOf(plan: string): number {
  try {
    const stored = Number(window.localStorage.getItem(LAST_LOOK_KEY_PREFIX + plan) ?? NEVER_LOOKED);
    return Number.isFinite(stored) ? stored : NEVER_LOOKED;
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    return NEVER_LOOKED;
  }
}

/** Keeps the newest row's stamp as this plan's last look. */
function rememberLook(plan: string, rows: readonly DispatcherDecided[]): void {
  const newest = rows.length > 0 ? epochOf(rows[rows.length - 1].at) : null;
  if (newest === null) return;
  try {
    window.localStorage.setItem(LAST_LOOK_KEY_PREFIX + plan, String(newest));
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    console.warn(`PlanDecided: the last look at ${plan} was not kept, storage refused it`, error);
  }
}
