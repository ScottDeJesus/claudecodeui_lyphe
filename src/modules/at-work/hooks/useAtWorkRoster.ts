import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCompanion, useCompanionPresence } from '@/modules/companion';
import { useSoulLaunches } from '@/modules/dispatch-souls';
import { useHeal } from '@/modules/heal';
import { DISPATCHER_ALL_TOPIC, RND_ALL_TOPIC, useLiveTopic } from '@/modules/live-bus';
import { api } from '@/shared/api';
import { useAwaitingInputSessionIdSet, useRunningSessions, useSubagentRunningSessionIdSet } from '@/shared/context/SessionProtectionContext';
import { useSubagentModelsBySession } from '@/shared/context/subagentModelsContext';
import type { RndPicture } from '@/shared/rnd-types';
import type { AtWorkAgent, AtWorkDoor, AtWorkPlace, AtWorkWaiting, CompanionPresence, DispatcherLanePicture } from '@/shared/types';

/** How long a core that ended well stands in its landing, then how long it takes to go, in ms (the design's lobe and settle). */
const LANDED_MS = 1400;
const LEAVING_MS = 800;

/** What a soul's work says about the form its core takes: a builder writes, a reviewer or a scout reads, the rest think. */
const WRITES = /build|fix|cut|write|implement|patch|make|code|hephaestus|prune/;
const READS = /review|athena|judge|check|test|verif|diagnos|read|scout|research|audit|rank/;

/** Where a soul's work stands when nothing in the app's pictures names its launch: launched by the dispatcher, by a chat, or by the house. */
function placeOfUnnamed(words: string, dispatcherWork: boolean, launchedBy: string | null): AtWorkPlace {
  if (dispatcherWork) return 'roadmap';
  if (launchedBy !== null) return 'chats';
  return /heal/.test(words) ? 'heal' : 'rnd';
}

/** The core's form for a soul's work, read off the words of its role and its soul. */
function formOfWork(words: string): AtWorkAgent['state'] {
  if (WRITES.test(words)) return 'writing';
  if (READS.test(words)) return 'reading';
  return 'thinking';
}

/** A model word out of a heal's builder line ("hephaestus · deepseek-v4"), or null where it names none. */
function modelInWords(words: string): string | null {
  const match = /(deepseek[\w.-]*|opus[\w.-]*|sonnet[\w.-]*|haiku[\w.-]*|fable[\w.-]*|claude[\w.-]*)/i.exec(words);
  return match === null ? null : match[1];
}

/** Whether an instant (ms, or an ISO stamp) falls on this device's today. */
function isToday(instant: number | string): boolean {
  return new Date(instant).toDateString() === new Date().toDateString();
}

/** A soul's name as a reader says it: its first letter up. */
function said(word: string): string {
  return word.length === 0 ? word : word.charAt(0).toUpperCase() + word.slice(1);
}

/** What the app knows of a launch from its pictures: the place its work belongs to, what it is called there, and where its Open goes. */
type Named = { place: AtWorkPlace; title: string; role: string; door: AtWorkDoor | null; project: string | null };

/** The roster at one reading, before the landings are added. */
type Reading = { agents: AtWorkAgent[]; waiting: AtWorkWaiting[]; landedToday: Partial<Record<AtWorkPlace, number>> };

/** An agent that has left the roster, kept for its landing: whether it ended well, and where it is in going (landing, then leaving). */
type Ghost = { agent: AtWorkAgent; landed: boolean; phase: 'landed' | 'leaving' };

/**
 * THE AT WORK ROSTER: every agent running now, joined from what the app already holds, with no request of its own but two small ones (the
 * bug dashboard's count of today's fixes, and the box's CPU load, read by the bench):
 * - the chats with a turn running (`useRunningSessions`), their helpers (`useSubagentModelsBySession`) and their asks;
 * - Kaylee, as the companion's presence says (`useCompanionPresence`), turned to the chat being read or drafted for, and waiting on you
 *   while an action Kaylee prepared is pending;
 * - every running soul (`useSoulLaunches`), placed by the picture that names its launch: a card's stage (Bugs), a plan's stage or a
 *   planner (Roadmap), a scout or the ranker (R&D); one no picture names stands where its launcher put it (the dispatcher's on the
 *   roadmap, a chat's among the chats, the house's in R&D or Heal). A soul the CPU limit holds is not on the floor but on the bench;
 * - each heal running (`useHeal`), where no soul of the heal's own stands for it;
 * - each plan and card that asks for a word, waiting on you.
 *
 * An agent that leaves the roster stays a moment longer for its landing: `landed` while it ended well (a soul's receipt says
 * completed, a heal done, a chat's turn ended), then `leaving` while its core sinks; one that failed or was stopped only leaves.
 *
 * `landedToday` counts, for the places that keep a record, what landed today: Bugs from the board's own dashboard, the roadmap's phases
 * done, the heals done, the scout back.
 *
 * Called once, by `AtWorkPanel`.
 */
export function useAtWorkRoster(): Reading {
  const { t } = useTranslation();
  const running = useRunningSessions();
  const awaiting = useAwaitingInputSessionIdSet();
  const helpersOut = useSubagentRunningSessionIdSet();
  const helperModels = useSubagentModelsBySession();
  const launches = useSoulLaunches();
  const lane = useLiveTopic<DispatcherLanePicture>(DISPATCHER_ALL_TOPIC)?.payload ?? null;
  const rnd = useLiveTopic<RndPicture>(RND_ALL_TOPIC)?.payload ?? null;
  const { summary } = useHeal();
  const { picture } = useCompanion();
  const presence = useCompanionPresence();

  // The bug board's own count of today's fixes, read again whenever a walk comes to done on the lane. Essential: it is fetched.
  const [fixedToday, setFixedToday] = useState<number | null>(null);
  const doneCards = (Array.isArray(lane?.cards) ? lane.cards : []).filter((card) => card.state === 'done').length;
  useEffect(() => {
    let live = true;
    void api.kanban.dashboard('all', 2)
      .then(async (response) => (response.ok ? (await response.json()) as unknown : null))
      .catch(() => null)
      .then((body) => {
        if (!live) return;
        const days = (body as { stats?: { byDay?: Array<{ fixed?: unknown }> } } | null)?.stats?.byDay;
        const last = Array.isArray(days) ? days[days.length - 1] : undefined;
        setFixedToday(typeof last?.fixed === 'number' ? last.fixed : null);
      });
    return () => {
      live = false;
    };
  }, [doneCards]);

  const reading = useMemo<Reading>(() => {
    // The words for each form, where nothing better says what an agent is doing.
    const words: Record<AtWorkAgent['state'], string> = {
      writing: t('atWork.doing.writing', { defaultValue: 'Writing' }),
      reading: t('atWork.doing.reading', { defaultValue: 'Reading' }),
      thinking: t('atWork.doing.thinking', { defaultValue: 'Thinking' }),
      speaking: t('atWork.doing.speaking', { defaultValue: 'Speaking' }),
      listening: t('atWork.doing.listening', { defaultValue: 'Listening' }),
      idle: t('atWork.doing.resting', { defaultValue: 'Resting' }),
    };
    const agents: AtWorkAgent[] = [];
    const waiting: AtWorkWaiting[] = [];
    const named = new Map<string, Named>();
    const cards = Array.isArray(lane?.cards) ? lane.cards : [];
    const plans = Array.isArray(lane?.plans) ? lane.plans : [];
    const planners = Array.isArray(lane?.planners) ? lane.planners : [];

    // WHAT THE PICTURES NAME: each launch the dispatcher's cards, plans and planners, and the scout's run, hold.
    for (const card of cards) {
      for (const stage of card.stages ?? []) {
        if (stage.launch_id) named.set(stage.launch_id, { place: 'bugs', title: card.title, role: stage.name, door: { kind: 'ticket', board: card.board, card: card.card }, project: null });
      }
    }
    for (const plan of plans) {
      const title = plan.delivers || plan.goal || plan.name;
      for (const phase of plan.phases ?? []) {
        for (const stage of phase.stages ?? []) {
          if (stage.launch_id) named.set(stage.launch_id, { place: 'roadmap', title: phase.title || title, role: stage.name, door: { kind: 'plan', plan: plan.name }, project: plan.repo || null });
        }
      }
    }
    for (const planner of planners) {
      if (!planner.launch_id) continue;
      // A planner is called by the plan it designs, in that plan's own words where the lane holds the plan.
      const plan = plans.find((each) => each.name === planner.plan);
      const title = plan ? plan.delivers || plan.goal || plan.name : planner.plan || planner.target;
      named.set(planner.launch_id, { place: 'roadmap', title, role: t('atWork.roles.planner', { defaultValue: 'Planner' }), door: planner.plan ? { kind: 'plan', plan: planner.plan } : null, project: plan?.repo || null });
    }
    const out = rnd?.scout?.out ?? null;
    for (const scout of out?.scouts ?? []) {
      if (scout.launch) named.set(scout.launch, { place: 'rnd', title: t('atWork.scoutOf', { defaultValue: 'Scouting {{source}}', source: scout.source }), role: t('atWork.roles.scout', { defaultValue: 'Scout' }), door: { kind: 'face', face: 'rnd' }, project: null });
    }
    if (out?.ranker?.launch) named.set(out.ranker.launch, { place: 'rnd', title: t('atWork.ranking', { defaultValue: 'Ranking what the scouts found' }), role: t('atWork.roles.ranker', { defaultValue: 'Ranker' }), door: { kind: 'face', face: 'rnd' }, project: null });

    const heals = (summary?.heals ?? []).filter((each) => each.status === 'running');

    // THE CHATS with a turn running.
    for (const run of running) {
      const helpers = helperModels.get(run.sessionId) ?? (helpersOut.has(run.sessionId) ? [''] : []);
      const asks = run.awaitingInput || awaiting.has(run.sessionId);
      agents.push({
        id: `chat:${run.sessionId}`,
        place: 'chats',
        title: run.sessionTitle,
        role: t('atWork.roles.chat', { defaultValue: 'Chat' }),
        project: run.projectDisplayName,
        model: run.model,
        provider: run.provider === 'claude' ? 'claude' : null,
        state: asks ? 'listening' : helpers.length > 0 ? 'writing' : 'thinking',
        needsYou: asks,
        doing: asks ? t('atWork.doing.asks', { defaultValue: 'Waiting on you' }) : helpers.length > 0
          ? t('atWork.doing.helpers', { defaultValue: 'Working with {{count}} helpers', count: helpers.length })
          : words.thinking,
        since: run.startedAt ?? null,
        helpers,
        link: null,
        phase: 'working',
        pip: null,
        tokens: null,
        costUsd: null,
        door: { kind: 'chat', sessionId: run.sessionId },
      });
    }

    // THE SOULS: on the floor while they run, on the bench while the CPU holds them.
    for (const launch of launches.values()) {
      if (launch.state !== 'running') continue;
      const known = named.get(launch.launch_id);
      const told = `${launch.role} ${launch.agent} ${launch.brief}`.toLowerCase();
      const place = known?.place ?? placeOfUnnamed(told, launch.dispatcher_work, launch.launched_by);
      // A heal's soul is the heal: where the heals picture holds a running heal, that heal stands for it on the floor.
      if (place === 'heal' && heals.length > 0) continue;
      const title = known?.title ?? (launch.brief.split('\n')[0].trim() || said(launch.agent) || t('atWork.roles.soul', { defaultValue: 'Soul' }));
      const role = known?.role ? said(known.role) : said(launch.role || launch.agent);
      if (launch.cpu_wait !== null) {
        waiting.push({ launchId: launch.launch_id, title, role, model: launch.model || null, place, since: launch.cpu_wait.since * 1000, words: launch.cpu_wait.words });
        continue;
      }
      const form = formOfWork(`${known?.role ?? ''} ${launch.role} ${launch.agent}`.toLowerCase());
      agents.push({
        id: `soul:${launch.launch_id}`,
        place,
        title,
        role,
        project: known?.project ?? null,
        model: launch.model || null,
        provider: launch.provider,
        state: form,
        needsYou: false,
        doing: words[form],
        since: launch.started_at * 1000,
        helpers: [],
        link: null,
        phase: 'working',
        pip: null,
        tokens: launch.tokens,
        costUsd: launch.cost_usd,
        door: known?.door ?? (place === 'heal' ? { kind: 'face', face: 'heal' } : place === 'rnd' ? { kind: 'face', face: 'rnd' } : null),
      });
    }

    // THE HEALS running, each one agent.
    for (const heal of heals) {
      agents.push({
        id: `heal:${heal.id}`,
        place: 'heal',
        title: heal.kind,
        role: t('atWork.roles.heal', { defaultValue: 'Heal' }),
        project: null,
        model: modelInWords(heal.builder),
        provider: /deepseek/i.test(heal.builder) ? 'deepseek' : null,
        state: 'thinking',
        needsYou: false,
        doing: words.thinking,
        since: heal.started_at * 1000,
        helpers: [],
        link: null,
        phase: 'working',
        pip: null,
        tokens: null,
        costUsd: null,
        door: { kind: 'face', face: 'heal' },
      });
    }

    // WHAT ASKS FOR A WORD: a plan stopped on its ask, a card asking.
    for (const plan of plans) {
      if (plan.asking === null || plan.asking === undefined) continue;
      agents.push({
        id: `ask:plan:${plan.name}`,
        place: 'roadmap',
        title: plan.delivers || plan.goal || plan.name,
        role: t('atWork.roles.plan', { defaultValue: 'Plan' }),
        project: plan.repo || null,
        model: null,
        provider: null,
        state: 'listening',
        needsYou: true,
        doing: t('atWork.doing.asks', { defaultValue: 'Waiting on you' }),
        since: plan.prompted_at ? Date.parse(plan.prompted_at) : null,
        helpers: [],
        link: null,
        phase: 'working',
        pip: null,
        tokens: null,
        costUsd: null,
        door: { kind: 'plan', plan: plan.name },
      });
    }
    for (const card of cards) {
      if (card.state !== 'asking') continue;
      agents.push({
        id: `ask:card:${card.board}/${card.card}`,
        place: 'bugs',
        title: card.title,
        role: t('atWork.roles.card', { defaultValue: 'Bug' }),
        project: null,
        model: null,
        provider: null,
        state: 'listening',
        needsYou: true,
        doing: t('atWork.doing.asks', { defaultValue: 'Waiting on you' }),
        since: null,
        helpers: [],
        link: null,
        phase: 'working',
        pip: null,
        tokens: null,
        costUsd: null,
        door: { kind: 'ticket', board: card.board, card: card.card },
      });
    }

    // KAYLEE, always on the floor: the form is the presence's, turned to the chat being read or drafted for when it is here too.
    const name = picture?.settings.name ?? t('companion.defaultName', { defaultValue: 'Kaylee' });
    const about = presence.session;
    const draftFor = picture?.draft?.target.kind === 'session' ? picture.draft.target.session : null;
    const toward = presence.state === 'drafting' ? draftFor ?? about : about;
    const linkId = toward !== null && agents.some((agent) => agent.id === `chat:${toward.sessionId}`) ? `chat:${toward.sessionId}` : null;
    const KAYLEE_FORM: Partial<Record<CompanionPresence['state'], AtWorkAgent['state']>> = {
      thinking: 'thinking', speaking: 'speaking', listening: 'listening', transcribing: 'listening', reading_session: 'reading',
      reading_code: 'reading', drafting: 'writing', walking: 'reading',
    };
    const KAYLEE_WORDS: Partial<Record<CompanionPresence['state'], string | undefined>> = {
      thinking: t('atWork.kaylee.thinking', { defaultValue: 'Thinking' }),
      speaking: t('atWork.kaylee.speaking', { defaultValue: 'Speaking' }),
      listening: t('atWork.kaylee.listening', { defaultValue: 'Listening' }),
      transcribing: t('atWork.kaylee.listening', { defaultValue: 'Listening' }),
      reading_session: about ? t('atWork.kaylee.readingChat', { defaultValue: 'Reading {{chat}}', chat: about.name }) : undefined,
      reading_code: presence.files?.length ? t('atWork.kaylee.readingFiles', { defaultValue: 'Reading {{files}}', files: presence.files.join(', ') }) : undefined,
      drafting: toward ? t('atWork.kaylee.drafting', { defaultValue: 'Drafting a reply to {{chat}}', chat: toward.name }) : undefined,
      walking: about ? t('atWork.kaylee.walking', { defaultValue: 'Walking you through {{chat}}', chat: about.name }) : undefined,
      asleep: t('atWork.kaylee.asleep', { defaultValue: 'Asleep' }),
    };
    const pending = picture?.pending ?? null;
    agents.push({
      id: 'kaylee',
      place: 'kaylee',
      title: name,
      role: t('atWork.roles.companion', { defaultValue: 'Companion' }),
      project: null,
      model: picture?.settings.model ?? null,
      provider: 'claude',
      state: pending !== null ? 'listening' : KAYLEE_FORM[presence.state] ?? 'idle',
      needsYou: pending !== null,
      doing: pending !== null ? t('atWork.kaylee.pending', { defaultValue: 'A prepared action waits for your word' }) : KAYLEE_WORDS[presence.state] ?? (draftFor !== null
        ? t('atWork.kaylee.holding', { defaultValue: 'Holding a draft for {{chat}}', chat: draftFor.name })
        : t('atWork.kaylee.resting', { defaultValue: 'Watching the floor' })),
      since: null,
      helpers: [],
      link: linkId ?? (draftFor !== null && agents.some((agent) => agent.id === `chat:${draftFor.sessionId}`) ? `chat:${draftFor.sessionId}` : null),
      phase: 'working',
      pip: null,
      tokens: null,
      costUsd: null,
      door: { kind: 'kaylee' },
    });

    // WHAT LANDED TODAY, where a record says.
    const landedToday: Partial<Record<AtWorkPlace, number>> = {};
    landedToday.roadmap = plans.reduce((sum, plan) => sum + (plan.phases ?? []).filter((phase) => phase.status === 'done' && phase.done_at !== null && isToday(phase.done_at)).length, 0);
    if (summary !== null) landedToday.heal = summary.heals.filter((each) => each.status === 'done' && each.ended_at !== null && isToday(each.ended_at * 1000)).length;
    const last = rnd?.scout?.last ?? null;
    landedToday.rnd = last !== null && last.outcome === 'done' && last.ended_at !== null && isToday(last.ended_at) ? 1 : 0;
    if (fixedToday !== null) landedToday.bugs = fixedToday;

    return { agents, waiting, landedToday };
  }, [t, running, awaiting, helpersOut, helperModels, launches, lane, rnd, summary, picture, presence, fixedToday]);

  // THE LANDINGS: an agent that left this reading stays a moment in its landing, then sinks, then goes. The departure is found in the
  // render that first reads it (the reading before is kept for that), so the core never leaves the floor for a frame before its landing.
  // The reading before this one, kept to find who left. Essential: a departure is a difference between two readings.
  const [last, setLast] = useState<Reading>(reading);
  // The agents that left and still stand for their landing. Essential: the roster no longer holds them.
  const [ghosts, setGhosts] = useState<readonly Ghost[]>([]);
  if (last !== reading) {
    const now = new Set(reading.agents.map((agent) => agent.id));
    const gone = last.agents
      .filter((agent) => !now.has(agent.id) && agent.phase === 'working')
      .map((agent): Ghost => {
        // Ended well: a soul's receipt says completed, a heal ended done, a chat's turn ended; an ask answered only leaves.
        const launch = agent.id.startsWith('soul:') ? launches.get(agent.id.slice(5)) : undefined;
        const heal = agent.id.startsWith('heal:') ? summary?.heals.find((each) => `heal:${each.id}` === agent.id) : undefined;
        const landed = launch !== undefined ? launch.state === 'completed' : heal !== undefined ? heal.status === 'done' : agent.id.startsWith('chat:');
        return { agent, landed, phase: landed ? 'landed' : 'leaving' };
      });
    setLast(reading);
    if (gone.length > 0) setGhosts((held) => [...held.filter((ghost) => !now.has(ghost.agent.id)), ...gone]);
  }

  // Each ghost's next step, timed once for the phase it is in (a landing turns to leaving, leaving ends): a new ghost never restarts
  // another's clock. The timers are kept by ghost and phase, and all are let go when the page goes.
  const timers = useRef(new Map<string, number>());
  useEffect(() => {
    const held = timers.current;
    for (const ghost of ghosts) {
      const key = `${ghost.agent.id}:${ghost.phase}`;
      if (held.has(key)) continue;
      held.set(key, window.setTimeout(() => {
        held.delete(key);
        setGhosts((kept) => (ghost.phase === 'landed'
          ? kept.map((each) => (each.agent.id === ghost.agent.id && each.phase === 'landed' ? { ...each, phase: 'leaving' } : each))
          : kept.filter((each) => !(each.agent.id === ghost.agent.id && each.phase === 'leaving'))));
      }, ghost.phase === 'landed' ? LANDED_MS : LEAVING_MS));
    }
  }, [ghosts]);
  useEffect(() => {
    const held = timers.current;
    return () => {
      for (const timer of held.values()) window.clearTimeout(timer);
      held.clear();
    };
  }, []);

  return useMemo(() => {
    if (ghosts.length === 0) return reading;
    const live = new Set(reading.agents.map((agent) => agent.id));
    const landing = ghosts
      .filter((ghost) => !live.has(ghost.agent.id))
      .map((ghost): AtWorkAgent => ({
        ...ghost.agent,
        phase: ghost.phase,
        state: ghost.landed ? 'speaking' : ghost.agent.state,
        needsYou: false,
        doing: ghost.landed ? t('atWork.doing.landed', { defaultValue: 'Landed' }) : t('atWork.doing.leaving', { defaultValue: 'Leaving the floor' }),
        pip: ghost.landed ? (ghost.agent.place === 'heal' ? t('atWork.pip.healed', { defaultValue: 'Healed' }) : t('atWork.pip.done', { defaultValue: 'Done' })) : null,
      }));
    return { ...reading, agents: [...reading.agents, ...landing] };
  }, [reading, ghosts, t]);
}
