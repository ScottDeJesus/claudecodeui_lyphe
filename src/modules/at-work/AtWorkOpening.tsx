import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { useChatHost } from '@/modules/chat-host';
import { CompanionDraftCard, useCompanion } from '@/modules/companion';
import { AT_WORK_PLACE_WORDS, TICKET_LANDING_PARAM } from '@/shared/constants';
import { usePlaceStrip } from '@/shared/context/PlaceStripContext';
import { useCpuRelease } from '@/shared/hooks/useCpuRelease';
import { useElapsed } from '@/shared/hooks/useElapsed';
import { useModelName } from '@/shared/hooks/useModelName';
import { useRevealCard } from '@/shared/hooks/useRevealCard';
import type { AstrolabePoint, AtWorkAgent, AtWorkDoor, AtWorkWaiting } from '@/shared/types';
import { Button, KeyValueList, Opening } from '@/shared/ui';

/** A model id or word as a family a reader knows ("Opus", "DeepSeek"), for a helper whose exact model the floor does not name. */
function familyOf(model: string): string {
  const match = /(opus|sonnet|haiku|fable|deepseek)/i.exec(model);
  if (match === null) return model === '' ? '?' : model;
  return match[1] === 'deepseek' ? 'DeepSeek' : match[1].charAt(0).toUpperCase() + match[1].slice(1).toLowerCase();
}

/** Where a mark on the floor stands, in client coordinates: the middle of the element that carries its anchor. */
function anchorOf(id: string): AstrolabePoint | null {
  const mark = document.querySelector<HTMLElement>(`[data-at-work-anchor="${CSS.escape(id)}"]`);
  if (!mark) return null;
  const box = mark.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/**
 * A value of the card, whole: it wraps where the list would cut it to one line. The floor's seat cuts its words to two lines on purpose,
 * and this card is where they stand whole (a place with its role, what the agent is doing, why it waits).
 */
const whole = (value: string | null) => (value === null || value === '' ? value : <span className="block whitespace-normal [overflow-wrap:anywhere]">{value}</span>);

type AtWorkOpeningProps = {
  /** The id of the agent pressed (`soul:<launch id>` for one on the bench), or null while none is open. */
  openId: string | null;
  agents: readonly AtWorkAgent[];
  waiting: readonly AtWorkWaiting[];
  onClose: () => void;
};

/**
 * WHAT A PRESS ON AN AGENT OPENS, hung from its core (a sheet at the foot on a phone): where it stands and what it is, its project, its model,
 * what it is doing, how long it has run, its helpers and what it has spent where a record says, and its one way on. Open goes to its chat
 * (floated over the floor), its plan's card, its bug's drawer, its face of Autopilot, or Kaylee's panel; an agent on the bench has Start
 * now instead. Where Kaylee holds a draft for the chat pressed (or Kaylee is pressed while holding one), the draft stands at the top
 * with its Send, the one card of it (`CompanionDraftCard`) that Kaylee's panel and station draw.
 *
 * Keyed by the agent, so a press on another while one is open places the new one by its own core.
 *
 * Used by this module's `AtWorkPanel`.
 */
export function AtWorkOpening({ openId, agents, waiting, onClose }: AtWorkOpeningProps) {
  const agent = openId === null ? null : agents.find((each) => each.id === openId) ?? null;
  const held = openId === null || agent !== null ? null : waiting.find((each) => `soul:${each.launchId}` === openId) ?? null;
  if (openId === null || (agent === null && held === null)) return null;
  return agent !== null
    ? <AgentOpening key={openId} agent={agent} onClose={onClose} />
    : held !== null ? <WaitingOpening key={openId} waiting={held} onClose={onClose} /> : null;
}

/** An agent on the floor, opened. */
function AgentOpening({ agent, onClose }: { agent: AtWorkAgent; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const chatHost = useChatHost();
  const revealCard = useRevealCard();
  const strip = usePlaceStrip();
  const { picture, editDraft, sendDraft, clearDraft, setOpen: setCompanionOpen } = useCompanion();
  const modelName = useModelName(agent.model);
  const elapsed = useElapsed(agent.since === null ? null : agent.since / 1000);
  const kaylee = agent.id === 'kaylee';
  const model = modelName ?? (agent.provider === 'deepseek' ? 'DeepSeek' : agent.model);
  // Where it stands and as what: a chat's role is its place's own name, so the place alone; Kaylee is the companion.
  const placeWord = t(`atWork.places.${agent.place}`, { defaultValue: AT_WORK_PLACE_WORDS[agent.place] });
  const place = kaylee ? t('atWork.roles.companion', { defaultValue: 'Companion' }) : agent.door?.kind === 'chat' ? placeWord : `${placeWord} · ${agent.role}`;

  // Kaylee's draft, where it is for this chat, or where Kaylee is the one pressed.
  const draft = picture?.draft ?? null;
  const forThis = draft !== null && (kaylee || (agent.door?.kind === 'chat' && draft.target.kind === 'session' && draft.target.session.sessionId === agent.door.sessionId));
  const name = picture?.settings.name ?? t('companion.defaultName', { defaultValue: 'Kaylee' });

  const go = useCallback((door: AtWorkDoor) => {
    onClose();
    switch (door.kind) {
      case 'chat':
        // As a chat is opened from the places: it floats over the page, which stays where it is.
        navigate(`/session/${door.sessionId}`);
        chatHost.open('panel');
        return;
      case 'plan':
        revealCard(door.plan);
        return;
      case 'ticket':
        navigate({ search: `?${new URLSearchParams({ [TICKET_LANDING_PARAM]: `${door.board}/${door.card}` })}` }, { replace: true });
        return;
      case 'face':
        strip?.pick(door.face);
        return;
      case 'kaylee':
        setCompanionOpen(true);
        return;
    }
  }, [onClose, navigate, chatHost, revealCard, strip, setCompanionOpen]);

  const spent = agent.costUsd !== null && agent.costUsd > 0
    ? `$${agent.costUsd.toFixed(2)}`
    : agent.tokens !== null && agent.tokens > 0 ? t('atWork.tokens', { defaultValue: '{{count}} tokens', count: agent.tokens }) : null;
  // Only what is known: a row with nothing to say is left out (Kaylee's place is the source line already).
  const rows: Array<readonly [string, string | null]> = [
    [t('atWork.card.place', { defaultValue: 'Place' }), kaylee ? null : place],
    [t('atWork.card.project', { defaultValue: 'Project' }), agent.project],
    [t('atWork.card.model', { defaultValue: 'Model' }), model],
    [t('atWork.card.doing', { defaultValue: 'Doing' }), agent.doing],
    [t('atWork.card.time', { defaultValue: 'Time' }), agent.since === null ? null : elapsed],
    [t('atWork.card.helpers', { defaultValue: 'Helpers' }), agent.helpers.length === 0 ? null : `${agent.helpers.length} · ${agent.helpers.map(familyOf).join(', ')}`],
    [t('atWork.card.spent', { defaultValue: 'Spent' }), spent],
  ];
  const items = rows.filter((row): row is readonly [string, string] => row[1] !== null && row[1] !== '');
  const status = agent.phase === 'landed' ? { word: t('atWork.status.landed', { defaultValue: 'Landed' }), tone: 'positive' as const } : undefined;

  return (
    <Opening
      open
      anchor={() => anchorOf(agent.id)}
      onClose={onClose}
      backLabel={t('atWork.card.back', { defaultValue: 'Back to the floor' })}
      source={place}
      title={agent.title}
      status={status}
      marks={{ 'data-at-work-opening': agent.id }}
    >
      {forThis && draft !== null && (
        <CompanionDraftCard
          draft={draft}
          name={name}
          targetWorking={!kaylee && agent.phase === 'working' && agent.state !== 'listening'}
          visible
          onEdit={editDraft}
          onSend={async (mode) => {
            await sendDraft(mode);
          }}
          onClear={clearDraft}
        />
      )}
      <KeyValueList items={items.map(([label, value]) => [label, whole(value)] as const)} />
      {agent.door !== null && (
        <div className="flex justify-end">
          <Button type="button" variant="secondary" size="sm" className="h-8 finger:h-11" onClick={() => agent.door !== null && go(agent.door)} data-at-work-go={agent.door.kind}>
            {agent.door.kind === 'kaylee' ? t('atWork.card.talk', { defaultValue: 'Talk to {{name}}', name }) : t('atWork.card.open', { defaultValue: 'Open' })}
          </Button>
        </div>
      )}
    </Opening>
  );
}

/** An agent on the bench, opened: the gate's words for why it waits, and its Start now. */
function WaitingOpening({ waiting, onClose }: { waiting: AtWorkWaiting; onClose: () => void }) {
  const { t } = useTranslation();
  const { release, busy } = useCpuRelease(waiting.launchId);
  const modelName = useModelName(waiting.model);
  const waited = useElapsed(waiting.since / 1000);
  const place = `${t(`atWork.places.${waiting.place}`, { defaultValue: AT_WORK_PLACE_WORDS[waiting.place] })} · ${waiting.role}`;
  return (
    <Opening
      open
      anchor={() => anchorOf(`soul:${waiting.launchId}`)}
      onClose={onClose}
      backLabel={t('atWork.card.back', { defaultValue: 'Back to the floor' })}
      source={place}
      title={waiting.title}
      status={{ word: t('cpuWait.waiting'), tone: 'warn' }}
      marks={{ 'data-at-work-opening': `soul:${waiting.launchId}` }}
    >
      <KeyValueList
        items={[
          [t('atWork.card.place', { defaultValue: 'Place' }), whole(place)],
          [t('atWork.card.model', { defaultValue: 'Model' }), modelName ?? waiting.model],
          [t('atWork.card.waited', { defaultValue: 'Waited' }), waited],
          [t('atWork.card.why', { defaultValue: 'Why' }), whole(waiting.words)],
        ]}
      />
      <div className="flex justify-end">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="h-8 finger:h-11"
          disabled={busy}
          title={t('cpuWait.overrideTitle')}
          onClick={() => {
            onClose();
            void release();
          }}
          data-cpu-wait-override=""
          data-launch-id={waiting.launchId}
        >
          {t('atWork.bench.start', { defaultValue: 'Start now' })}
        </Button>
      </div>
    </Opening>
  );
}
