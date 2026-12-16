import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import { AT_WORK_PLACE_WORDS, AT_WORK_PLACES, SCREEN_FRAME, SUBAGENT_DOT_FILL } from '@/shared/constants';
import { useElapsed } from '@/shared/hooks/useElapsed';
import { useModelName } from '@/shared/hooks/useModelName';
import { useCoreMaterials } from '@/shared/hooks/useCoreMaterials';
import type { AtWorkAgent } from '@/shared/types';
import { Rule, ScrollArea, SignalLoop } from '@/shared/ui';
import { cn } from '@/shared/utils';

type AtWorkListProps = {
  agents: readonly AtWorkAgent[];
  openId: string | null;
  onOpen: (id: string) => void;
};

/**
 * THE LIST: the floor's agents as rows, a section for each place that has any, in the floor's order. Each row is a press that opens the
 * agent as its core does: its loop in its model's colour, its name, its role, what it is doing (green as it lands), its model and how
 * long it has run, every word whole (a long one wraps and the row grows). On a phone a row is its name over what it is doing, and its time.
 *
 * Used by this module's `AtWorkPanel`, the list face of At work.
 */
export function AtWorkList({ agents, openId, onOpen }: AtWorkListProps) {
  const { t } = useTranslation();
  const kaylee = agents.find((agent) => agent.id === 'kaylee') ?? null;
  const groups = AT_WORK_PLACES
    .map((place) => ({ place, rows: agents.filter((agent) => agent.place === place && agent.phase !== 'leaving') }))
    .filter((group) => group.rows.length > 0);

  return (
    <ScrollArea className="h-full">
      <div className={cn(SCREEN_FRAME, 'flex flex-col gap-6 pb-6 pt-3')} data-at-work-list="">
        {groups.map(({ place, rows }) => {
          const name = place === 'kaylee' ? kaylee?.title ?? AT_WORK_PLACE_WORDS.kaylee : t(`atWork.places.${place}`, { defaultValue: AT_WORK_PLACE_WORDS[place] });
          return (
            <section key={place} className="flex min-w-0 flex-col gap-1" aria-label={name} data-at-work-group={place}>
              <Rule end={<span className="font-mono text-[10.5px] text-muted-foreground">{rows.length}</span>}>{name}</Rule>
              <ul className="flex flex-col">
                {rows.map((agent) => (
                  <li key={agent.id}>
                    <Row agent={agent} open={openId === agent.id} onOpen={onOpen} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </ScrollArea>
  );
}

/** A row's small mono words: wrapped whole, never cut. */
const CAPS = 'font-mono text-[10.5px] uppercase leading-4 tracking-wider [overflow-wrap:anywhere]';

/** One agent as a row: a press that opens it, every word of it whole (a long name wraps and the row grows). */
function Row({ agent, open, onOpen }: { agent: AtWorkAgent; open: boolean; onOpen: (id: string) => void }) {
  const modelName = useModelName(agent.model);
  const elapsed = useElapsed(agent.since === null ? null : agent.since / 1000);
  const model = modelName ?? (agent.provider === 'deepseek' ? 'DeepSeek' : agent.model);
  const material = useCoreMaterials().materialOf(agent.model ?? '');
  const doingTone = agent.phase === 'landed' ? 'text-[var(--pos-ink)]' : 'text-muted-foreground';
  const loop = agent.state === 'idle' || agent.state === 'listening' ? 'idle' : agent.state === 'thinking' ? 'thinking' : 'working';
  const label = [agent.title, agent.role, model, agent.doing].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      className={cn('at-work-row rounded-md hover:bg-muted', open && 'bg-muted')}
      data-at-work-agent={agent.id}
      data-ast-keeps-opening=""
      aria-label={label}
      aria-expanded={open}
      onClick={() => onOpen(agent.id)}
    >
      <span className="at-work-row-mark" data-at-work-anchor={agent.id} style={{ '--at-work-helper': SUBAGENT_DOT_FILL[material] } as CSSProperties}>
        <SignalLoop state={loop} size={16} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-sm text-foreground [overflow-wrap:anywhere]">{agent.title}</span>
        <span className={cn(CAPS, 'sm:hidden', doingTone)}>{agent.doing}</span>
      </span>
      <span className={cn(CAPS, 'hidden text-muted-foreground sm:block')}>{agent.role}</span>
      <span className={cn(CAPS, 'hidden sm:block', doingTone)}>{agent.doing}</span>
      <span className={cn(CAPS, 'hidden text-muted-foreground sm:block')}>{model}</span>
      <span className="text-right font-mono text-[10.5px] leading-4 tabular-nums whitespace-nowrap text-muted-foreground">{agent.since === null ? '' : elapsed}</span>
    </button>
  );
}
