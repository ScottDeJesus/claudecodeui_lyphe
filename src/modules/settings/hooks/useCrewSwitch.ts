import { useCallback, useEffect, useRef, useState } from 'react';

import { type NotSaved, type Written, writeSetting } from '@/modules/settings/hooks/notSaved';
import { api } from '@/shared/api';

/** The dispatcher's two words for who picks a phase's crew: Odysseus, the planner, or the pipeline file. Sent and drawn as they are. */
export type CrewBy = 'odysseus' | 'script';

/** On how many recorded launches (`recorded`) the pipeline file named the crew Odysseus named (`same`). */
type CrewPicks = { recorded: number; same: number };

/** The switch and its evidence as the server last read them from the dispatcher. `picks` is `null` when the count could not be read. */
type CrewReading = { by: CrewBy; picks: CrewPicks | null };

/** Is `value` one of the two words? Used by `RunnerCrewRow` to take the dropdown's pick without a cast. */
export function isCrewBy(value: unknown): value is CrewBy {
  return value === 'odysseus' || value === 'script';
}

/**
 * The reading in a GET or PUT answer, or `null` when the body is not one (the API's `{success:false,…}` envelope parses too). A `picks`
 * not in its shape reads as `null`: an unknown count, which the row does not draw, never a count of none.
 */
function readingOf(body: unknown): CrewReading | null {
  if (typeof body !== 'object' || body === null || !('by' in body) || !isCrewBy(body.by)) return null;
  const picks = 'picks' in body ? picksOf(body.picks) : null;
  return { by: body.by, picks };
}

function picksOf(value: unknown): CrewPicks | null {
  if (typeof value !== 'object' || value === null || !('recorded' in value) || !('same' in value)) return null;
  const { recorded, same } = value;
  if (!isCount(recorded) || !isCount(same)) return null;
  return { recorded, same };
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/** The switch as the dispatcher holds it, or `null` when it could not be asked. */
async function readCrew(): Promise<CrewReading | null> {
  try {
    const response = await api.settings.pipelineCrew();
    if (!response.ok) return null;
    return readingOf(await response.json());
  } catch (error) {
    console.error('Error loading who picks the crew:', error);
    return null;
  }
}

/**
 * The write: what the dispatcher read back after it, or why it did not land. A refused write is no reading: the row must not keep the
 * word it asked for over a switch that never took it.
 */
function writeCrew(next: CrewBy): Promise<Written<CrewReading>> {
  return writeSetting(() => api.settings.savePipelineCrew({ by: next }), readingOf);
}

/** One read, handed to `apply` unless `isStale` says a write has overtaken it; outside the hook so the mount effect sets no state itself. */
async function load(isStale: () => boolean, apply: (truth: CrewReading | null) => void): Promise<void> {
  const truth = await readCrew();
  if (!isStale()) apply(truth);
}

type CrewSwitch = {
  /** The word as the dispatcher last answered it, or `null` while no read has succeeded. */
  by: CrewBy | null;
  /** The agreement count, or `null` while unread or when the dispatcher could not count it. */
  picks: CrewPicks | null;
  /** True once a read has failed: the switch is unknown, which is not either word. */
  unreadable: boolean;
  /** True while a write is in flight. */
  saving: boolean;
  /** The last write that did not land, with the dispatcher's own sentence for it; `null` once a write lands or the next pick is made. */
  notSaved: NotSaved | null;
  /** Set the word. A pick while a write is in flight is folded into the next write rather than dropped. */
  setBy: (next: CrewBy) => Promise<void>;
  /** Ask the server again — the way out of an unreadable switch. */
  refresh: () => Promise<void>;
};

/**
 * The one reader and writer of who picks the crew in `src/`. Used by the settings module's `RunnerCrewRow`, which composes it.
 *
 * The word is the dispatcher's, not a client preference: every read is a request to the server, which asks the dispatcher. One switch, so
 * one order of answers, as `useCpuLimit` keeps it: every write retires the reads asked before it (`generation`), and no read is asked while
 * a write is in flight — that write's own answer is already coming.
 */
export function useCrewSwitch(): CrewSwitch {
  // The word and its count as the server last answered them. State, because the dropdown and the line under it draw them; `null` until
  // the server answers, since there is no honest word to draw before then.
  const [reading, setReading] = useState<CrewReading | null>(null);
  // Set when a read comes back with nothing, so the row says the switch is unknown rather than draw a word it does not have.
  const [unreadable, setUnreadable] = useState(false);
  // Held while a write is in flight; the row marks its dropdown busy from it for assistive tech.
  const [saving, setSaving] = useState(false);
  // The last write that did not land, so the row says so under its dropdown rather than snap back in silence.
  const [notSaved, setNotSaved] = useState<NotSaved | null>(null);
  /** Whether a write loop is running — a ref, because the picks that fold into it must see it at once. */
  const writing = useRef(false);
  /** The newest word a pick asked for while a write was in flight; the loop in `setBy` writes it next. */
  const pending = useRef<CrewBy | null>(null);
  /** Bumped by every write, so a read that started before it can tell it is stale. */
  const generation = useRef(0);

  /** What a read does to the row: a reading replaces it, no answer says the switch is unknown. */
  const apply = useCallback((truth: CrewReading | null) => {
    setUnreadable(truth === null);
    if (truth !== null) setReading(truth);
  }, []);

  const refresh = useCallback(async () => {
    if (writing.current) return;
    const asked = generation.current;
    await load(() => generation.current !== asked || writing.current, apply);
  }, [apply]);

  useEffect(() => {
    void refresh();
    // Coming back to the page is the moment the word can have moved under a mounted row — a terminal's `dispatcher pipeline switch`.
    // `visibilitychange` beside `focus` because iOS Safari fires no reliable blur/focus on an app switch.
    const onFocus = () => { void refresh(); };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') onFocus();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [refresh]);

  const setBy = useCallback(async (next: CrewBy) => {
    // Optimistic, then corrected by what the dispatcher reads back. The count is the dispatcher's, so it is kept as it was.
    setReading((held) => (held === null ? held : { ...held, by: next }));
    // The next attempt: the last refusal's line goes with it.
    setNotSaved(null);
    setUnreadable(false);
    if (writing.current) {
      pending.current = next;
      return;
    }
    writing.current = true;
    setSaving(true);
    let target: CrewBy | null = next;
    while (target !== null) {
      generation.current += 1;
      const { truth: settled, notSaved: problem } = await writeCrew(target);
      // The last write's verdict stands under the dropdown: a write that lands takes down the line a refusal before it drew.
      setNotSaved(problem);
      // A pick that asked for the word the switch now holds has nothing left to write.
      if (settled !== null && pending.current === settled.by) pending.current = null;
      if (settled !== null) {
        if (pending.current === null) setReading(settled);
        // A write the file took is a known setting, even after a refused write's re-read failed.
        setUnreadable(false);
      } else {
        // The write failed: the row must show the dispatcher's truth, not the word it asked for.
        generation.current += 1;
        // A pick waiting behind this write is kept and written next: one refusal says nothing about the pick made after it.
        const truth = await readCrew();
        setReading(truth);
        setUnreadable(truth === null);
      }
      target = pending.current;
      pending.current = null;
    }
    writing.current = false;
    setSaving(false);
  }, []);

  return {
    by: reading === null ? null : reading.by,
    picks: reading === null ? null : reading.picks,
    unreadable,
    saving,
    notSaved,
    setBy,
    refresh,
  };
}
