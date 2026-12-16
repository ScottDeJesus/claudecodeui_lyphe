import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { AgentLaunchProfile } from '@/shared/agent-launch-types';
import { Badge, Banner, Button, Card, Field, Input, Select, Spinner } from '@/shared/ui';
import { cn } from '@/shared/utils';

type AgentLaunchProfilesProps = {
  profiles: AgentLaunchProfile[];
  /** The census's `profiles_problem`: the CLI's own sentence for a profiles file it could not read, else null. */
  problem: string | null;
  /** True while a profile write is in flight: the whole strip is held. */
  held: boolean;
  /** True when the table refused the last profile change: the strip wears the mark the banner names, and an open name field stays open. */
  refused: boolean;
  onSave: (name: string, replace: boolean) => void;
  onLoad: (name: string) => void;
  onDelete: (name: string) => void;
};

/** A question the strip asks before it calls out: what would be done, and to which profile. */
type Asking = { act: 'load' | 'delete' | 'replace'; name: string };

/** The naming rule is Python's; this only stops the field at the length that rule refuses past. */
const NAME_MAX = 40;
const NAME_ID = 'agent-profile-name';
/** Every button of the strip is the quiet one (Astrolabe's Button page: one primary per view, quiet everywhere else). */
const QUIET = { variant: 'outline', size: 'sm' } as const;
/** A press keeps its own width in a wrapping row and is a thumb's 44 px under a finger. */
const PRESS = 'flex-none finger:min-h-11 finger:min-w-11';
const ASK = { load: 'agentLaunch.profiles.askLoad', delete: 'agentLaunch.profiles.askDelete', replace: 'agentLaunch.profiles.askReplace' } as const;
const YES = { load: 'agentLaunch.profiles.yesLoad', delete: 'agentLaunch.profiles.yesDelete', replace: 'agentLaunch.profiles.yesReplace' } as const;
const NO = { load: 'agentLaunch.profiles.noLoad', delete: 'agentLaunch.profiles.noDelete', replace: 'agentLaunch.profiles.noReplace' } as const;

/** `saved_at` (UTC, to the second) on the reader's own clock; a word that is no date is shown as it came. */
function savedWhen(savedAt: string): string {
  const at = new Date(savedAt);
  return Number.isNaN(at.getTime()) ? savedAt : at.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/**
 * The Profiles strip of Agent Chains: the launch table saved whole under a name, and loaded back.
 *
 * Rendered by AgentLaunchPanel between the notices and the Defaults, only when the census carries `profiles`.
 * It keeps no profile and no copy of a word: names, dates and the current mark are the census's (INV-5703).
 *
 * READ IN THIS ORDER. One sentence says which profile the table stands as, or that it matches none. Then the
 * chooser, standing on the first current profile, with every current profile saying so in its list. The chosen
 * profile's "current" mark and saved date keep a line of their own under the chooser at every width: beside it
 * their width moved the presses with each pick. Load and Delete stand beside the chooser, because they act on the
 * chosen profile; Save as apart, because it acts on the table. With no profile saved there is the
 * sentence and Save as alone. A profiles file the CLI could not read shows its sentence and no control: every
 * write would be refused until the file is mended by hand. Below 48rem of panel the chooser takes the whole
 * width and the presses sit beneath it.
 *
 * EVERY QUESTION IS ASKED IN THE STRIP. A load, a delete and a save over a listed name each wait for a yes in one
 * line under the controls: no dialog, no `window.confirm`, no kit Tooltip, which draws behind the window
 * (MAN-7427). Only the yes calls out. Enter in the name field saves and never answers a question.
 *
 * HELD AS A ROW IS HELD (MAN-7420): dimmed, pointer off, `aria-busy`, every handler returning early, nothing
 * `disabled`. The name field stays open through the hold and closes when it lifts unrefused; a refusal leaves it
 * open with what was typed, and the panel's banner carries the CLI's sentence.
 */
export function AgentLaunchProfiles({ profiles, problem, held, refused, onSave, onLoad, onDelete }: AgentLaunchProfilesProps) {
  const { t } = useTranslation();
  // The name the reader picked in the chooser: null until they pick one, and then the chooser stands on the first current profile, read from props.
  const [picked, setPicked] = useState<string | null>(null);
  // What the open name field holds, null while it is closed: the reader's own typing, which no prop carries and a refusal must leave standing.
  const [typed, setTyped] = useState<string | null>(null);
  // The one question asked inline (a load, a delete or a replace waiting for its yes), null when none: no dialog may open over this window.
  const [asking, setAsking] = useState<Asking | null>(null);
  // Whether the last render was held: the render where the hold lifts unrefused is the one that learns a save landed, and it closes the name field.
  const [wasHeld, setWasHeld] = useState(held);
  if (wasHeld !== held) {
    setWasHeld(held);
    if (!held && !refused) setTyped(null);
  }
  const root = useRef<HTMLDivElement>(null);
  // The press that opened the name field or a question: where focus goes back when that closes.
  const opener = useRef<HTMLButtonElement | null>(null);

  // Closing the field or a question removes the button that held focus. Hand it back (to the name field while it stands, else to the press that
  // opened what closed) so a keyboard keeps its place; a reader who moved focus elsewhere keeps theirs.
  useEffect(() => {
    const page = root.current?.ownerDocument;
    if (!page || asking !== null || page.activeElement !== page.body) return;
    (typed !== null ? page.getElementById(NAME_ID) : opener.current)?.focus();
  }, [asking, typed]);

  const current = profiles.find((profile) => profile.current) ?? null;
  const chosen = profiles.find((profile) => profile.name === picked) ?? current;
  const name = typed?.trim() ?? '';
  // Python's rule is case-folded; lower case is the near side of it, and the CLI still refuses what this misses.
  const twin = name === '' ? undefined : profiles.find((profile) => profile.name.toLowerCase() === name.toLowerCase());
  const status =
    profiles.length === 0
      ? t('agentLaunch.profiles.empty')
      : current
        ? t('agentLaunch.profiles.savedAs', { name: current.name })
        : t('agentLaunch.profiles.noneCurrent');

  const pick = (next: string) => {
    if (held) return;
    setPicked(next);
    setAsking(null);
  };
  const toggleName = (event: MouseEvent<HTMLButtonElement>) => {
    if (held) return;
    opener.current = event.currentTarget;
    setTyped((was) => (was === null ? '' : null));
    setAsking(null);
  };
  const closeName = () => {
    if (held) return;
    setTyped(null);
    setAsking(null);
  };
  const save = () => {
    if (held || name === '') return;
    if (twin) {
      setAsking({ act: 'replace', name: twin.name });
      return;
    }
    onSave(name, false);
    setPicked(name);
  };
  const ask = (event: MouseEvent<HTMLButtonElement>, act: 'load' | 'delete') => {
    if (held || !chosen || (act === 'load' && chosen.current)) return;
    opener.current = event.currentTarget;
    setTyped(null);
    setAsking({ act, name: chosen.name });
  };
  const answer = (yes: boolean) => {
    if (held || asking === null) return;
    if (yes && asking.act === 'load') onLoad(asking.name);
    if (yes && asking.act === 'delete') onDelete(asking.name);
    if (yes && asking.act === 'replace') {
      onSave(name, true);
      setPicked(name);
    }
    setAsking(null);
  };

  return (
    <Card className="min-w-0" role="region" aria-labelledby="agent-profiles-title" data-agent-profiles data-held={held || undefined} aria-busy={held || undefined}>
      <div ref={root} className={cn('flex min-w-0 flex-col gap-3 p-4', held && 'pointer-events-none opacity-60')}>
        <div className="flex flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 id="agent-profiles-title" className="text-sm font-medium">{t('agentLaunch.profiles.title')}</h3>
            {held && (
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" data-agent-saving>
                <Spinner size={14} />
                {t('agentLaunch.profiles.working')}
              </span>
            )}
            {refused && (
              <Badge as="span" tone="warn" className="vv-badge--compact gap-1" data-agent-refused-row>
                <span aria-hidden="true">▲</span>
                {t('agentLaunch.profiles.refused')}
              </Badge>
            )}
          </div>
          {problem === null && <p className="text-xs text-muted-foreground" data-agent-profiles-status>{status}</p>}
        </div>

        {problem !== null ? (
          <Banner tone="warn">
            <p className="font-medium">{t('agentLaunch.profiles.problem')}</p>
            <p className="break-words">{problem}</p>
          </Banner>
        ) : (
          <>
            <div className="flex min-w-0 flex-col gap-3 [@container(min-width:48rem)]:flex-row [@container(min-width:48rem)]:items-start">
              {profiles.length > 0 && (
                <div className="flex w-full min-w-0 flex-col gap-2 [&>.vv-select]:w-full [@container(min-width:48rem)]:w-72 [@container(min-width:48rem)]:flex-none">
                  <Select
                    options={profiles.map((profile) => ({ value: profile.name, label: profile.name, ...(profile.current ? { hint: t('agentLaunch.profiles.current') } : {}) }))}
                    value={chosen?.name ?? ''}
                    onChange={pick}
                    placeholder={t('agentLaunch.profiles.choose')}
                    ariaLabel={t('agentLaunch.profiles.chooser')}
                    size="sm"
                  />
                  {chosen && (
                    <span className="inline-flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground" data-agent-profile-chosen>
                      {chosen.current && (
                        <Badge as="span" tone="positive" className="vv-badge--compact gap-1" data-agent-profile-current>
                          <span aria-hidden="true">✓</span>
                          {t('agentLaunch.profiles.current')}
                        </Badge>
                      )}
                      <span>{t('agentLaunch.profiles.savedAt', { when: savedWhen(chosen.saved_at) })}</span>
                    </span>
                  )}
                </div>
              )}
              <div className="flex min-w-0 flex-wrap items-center gap-2 [@container(min-width:48rem)]:flex-1">
                {profiles.length > 0 && (
                  <>
                    <Button
                      {...QUIET}
                      className={PRESS}
                      aria-disabled={!chosen || chosen.current || undefined}
                      title={chosen?.current ? t('agentLaunch.profiles.loadCurrent') : undefined}
                      onClick={(event) => ask(event, 'load')}
                    >
                      {t('agentLaunch.profiles.load')}
                    </Button>
                    <Button {...QUIET} className={PRESS} aria-disabled={!chosen || undefined} onClick={(event) => ask(event, 'delete')}>
                      {t('agentLaunch.profiles.delete')}
                    </Button>
                  </>
                )}
                <Button {...QUIET} className={cn(PRESS, profiles.length > 0 && 'ml-auto')} aria-expanded={typed !== null} onClick={toggleName}>
                  {t('agentLaunch.profiles.saveAs')}
                </Button>
              </div>
            </div>

            {typed !== null && (
              <div className="flex min-w-0 flex-wrap items-end gap-2" data-agent-profile-name>
                <div className="w-full min-w-0 [@container(min-width:48rem)]:w-auto [@container(min-width:48rem)]:max-w-sm [@container(min-width:48rem)]:flex-1">
                  <Field label={t('agentLaunch.profiles.nameLabel')} htmlFor={NAME_ID}>
                    <Input
                      id={NAME_ID}
                      value={typed}
                      maxLength={NAME_MAX}
                      autoFocus
                      autoComplete="off"
                      spellCheck={false}
                      readOnly={held}
                      placeholder={t('agentLaunch.profiles.namePlaceholder')}
                      onChange={(event) => {
                        if (held) return;
                        setTyped(event.target.value);
                        setAsking(null);
                      }}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter' || event.repeat || event.nativeEvent.isComposing) return;
                        event.preventDefault();
                        save();
                      }}
                    />
                  </Field>
                </div>
                <Button {...QUIET} className={PRESS} aria-disabled={name === '' || undefined} onClick={save}>
                  {t('agentLaunch.profiles.save')}
                </Button>
                <Button {...QUIET} className={PRESS} onClick={closeName}>
                  {t('agentLaunch.profiles.cancel')}
                </Button>
              </div>
            )}

            {asking && (
              <div role="alert" data-agent-profile-question={asking.act}>
                <Banner
                  tone="warn"
                  action={
                    <>
                      <Button {...QUIET} className={PRESS} onClick={() => answer(true)}>
                        {t(YES[asking.act])}
                      </Button>
                      <Button {...QUIET} className={PRESS} onClick={() => answer(false)}>
                        {t(NO[asking.act])}
                      </Button>
                    </>
                  }
                >
                  <p className="break-words">{t(ASK[asking.act], { name: asking.name })}</p>
                </Banner>
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
