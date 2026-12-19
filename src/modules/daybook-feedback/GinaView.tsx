import { Inbox, MessageCircleQuestion, RotateCw } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { GinaHead } from '@/modules/daybook-feedback/GinaHead';
import { useNoteActs } from '@/modules/daybook-feedback/hooks/useNoteActs';
import { useNotesRead } from '@/modules/daybook-feedback/hooks/useNotesRead';
import { NoteList } from '@/modules/daybook-feedback/NoteList';
import { NoteSheet } from '@/modules/daybook-feedback/NoteSheet';
import { noteOnSheet, orderNotes, type GinaRead, type GinaRecorded } from '@/modules/daybook-feedback/utils/ginaModel';
import type { GinaNote, GinaNotesState } from '@/shared/daybook-feedback-types';
import { Banner, Button, EmptyState, IconWord, Spinner } from '@/shared/ui';

type GinaViewProps = {
  /** The face is the one on screen. Hidden, it reads nothing and holds no feed. */
  shown: boolean;
};

/**
 * THE GINA FACE, the strip's tenth, after Proving: what Gina sent from the Daybook's ? button, and what became of each.
 *
 * The head answers first: how many of her notes wait for a decision ("Gina has *3 notes waiting*", in the warn ink: a
 * waiting note is his to decide, never an alarm), with Waiting · All and Refresh. Under it the list: the waiting notes
 * oldest first, so the longest waiting stands on top, and under All the decided ones after them, newest first. A press
 * on a row opens its sheet (`NoteSheet`): her words whole, when, who, through which door, where she was, and while it
 * waits the three acts.
 *
 * EVERY STATE IS DRAWN. Loading, held back 150 ms so a fast read never flashes it; the lane's 503 in words (the Daybook
 * not answering, or its secret unreadable) with Try again; empty (Nothing from Gina yet under All, Nothing waiting with
 * Show all under Waiting); the list; a note open; an act running, refused, or made but not recorded (`ActFoot`).
 *
 * Hidden, it reads nothing: the read and the feed live only while `shown`. Mounted by src/modules/cerberus
 * (`CerberusPanel`, inside its `KeptView` for 'gina').
 */
export function GinaView({ shown }: GinaViewProps) {
  const headingId = useId();
  const [state, setState] = useState<GinaNotesState>('waiting');
  const [openId, setOpenId] = useState<number | null>(null);
  // The note as it stood when it was pressed, and the decision an act just recorded: a decided note leaves the Waiting list
  // while his sheet is still on it, and the sheet says what it became before the list is read again.
  const [opened, setOpened] = useState<GinaNote | null>(null);
  const [recorded, setRecorded] = useState<GinaRecorded | null>(null);

  const { read, refresh, readAgain, readAt } = useNotesRead(shown, state);
  const { act, fileBug, makeFeature, setAside, clear } = useNoteActs((id, outcome) => {
    setRecorded({ id, outcome });
    readAgain();
  });
  // Every age is counted from the newest read: nothing ticks, so nothing re-reads to keep a minute true.
  const now = readAt;

  const notes = read.phase === 'ready' ? read.notes : [];
  const { waiting, decided } = orderNotes(notes, state);
  const open = noteOnSheet(notes, opened, openId, recorded);
  const openNote = (id: number) => {
    setOpenId(id);
    setOpened(notes.find((note) => note.id === id) ?? null);
  };
  const close = () => {
    clear();
    setOpenId(null);
    setOpened(null);
    setRecorded(null);
  };

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 max-w-[1180px] flex-col gap-5 px-[clamp(16px,4cqi,32px)] pb-7 pt-5" data-gina-view={read.phase}>
      <GinaHead
        headingId={headingId}
        read={read}
        oldest={waiting[0]?.sent_at ?? null}
        decided={decided.length}
        state={state}
        now={now}
        onState={setState}
        onRefresh={refresh}
      />
      <GinaBody read={read} waiting={waiting} decided={decided} state={state} now={now} onOpen={openNote} onRetry={refresh} onAll={() => setState('all')} />
      {open !== null && (
        <NoteSheet key={open.id} note={open} now={now} act={act} onClose={close} onBug={fileBug} onFeature={makeFeature} onAside={setAside} onClearAct={clear} />
      )}
    </section>
  );
}

type GinaBodyProps = {
  read: GinaRead;
  waiting: GinaNote[];
  decided: GinaNote[];
  state: GinaNotesState;
  now: number;
  onOpen: (id: number) => void;
  onRetry: () => void;
  onAll: () => void;
};

/** What stands under the head: the read's state, or the list. */
function GinaBody({ read, waiting, decided, state, now, onOpen, onRetry, onAll }: GinaBodyProps) {
  const { t } = useTranslation();
  const g = 'cerberus.gina';

  if (read.phase === 'loading') {
    // The room the list will take is kept while the read is out, so nothing jumps when it lands.
    return (
      <div aria-busy="true" className="flex min-h-40 items-center justify-center" data-gina-loading>
        {read.held && <Spinner label={t(`${g}.loading`)} />}
      </div>
    );
  }

  if (read.phase === 'trouble') {
    // Warn, not danger: nothing was refused, the lane could not reach the Daybook or read its key, and the next read may.
    const retry = t(`${g}.trouble.retry`);
    return (
      <div role="alert" data-gina-trouble={read.trouble}>
        <Banner
          tone="warn"
          action={(
            <Button variant="tonal" size="sm" className="h-8 flex-none px-2.5 text-xs max-md:h-11 finger:size-11 finger:px-0" aria-label={retry} title={retry} onClick={onRetry} data-gina-retry>
              <IconWord icon={RotateCw} word={retry} />
            </Button>
          )}
        >
          <p className="text-sm font-medium">{t(`${g}.trouble.${read.trouble}`)}</p>
          <p className="mt-0.5 text-xs">{t(`${g}.trouble.${read.trouble}Help`)}</p>
          {read.detail !== null && <p className="mt-1 font-mono text-[11.5px] break-words">{read.detail}</p>}
        </Banner>
      </div>
    );
  }

  if (waiting.length === 0 && decided.length === 0) {
    return (
      <div data-gina-empty={state}>
        {state === 'waiting' ? (
          <EmptyState icon={Inbox} title={t(`${g}.empty.waitingTitle`)} message={t(`${g}.empty.waitingMessage`)} actionLabel={t(`${g}.empty.showAll`)} onAction={onAll} />
        ) : (
          <EmptyState icon={MessageCircleQuestion} title={t(`${g}.empty.title`)} message={t(`${g}.empty.message`)} />
        )}
      </div>
    );
  }

  return <NoteList waiting={waiting} decided={decided} state={state} now={now} onOpen={onOpen} />;
}
