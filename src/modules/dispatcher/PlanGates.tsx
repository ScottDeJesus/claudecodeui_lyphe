import { ScrollText, X } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { SubagentTranscriptView } from '@/modules/chat';
import { SpendColumns } from '@/modules/dispatcher/SpendColumns';
import { humanizeDuration, spendParts } from '@/shared/spend';
import type { DispatcherGate } from '@/shared/types';
import { Badge, Button, Dialog, DialogContent, DialogTitle, SignalLoop } from '@/shared/ui';

/** The four gates in the order the work passes them. A gate is drawn only when it is named here, so none reaches the card unnamed or out of its place. */
const GATE_ORDER: readonly DispatcherGate['gate'][] = ['scenarios', 'build', 'review', 'docs'];

/** The key of each gate's name. */
const GATE_NAMES: Record<DispatcherGate['gate'], string> = {
  scenarios: 'dispatcher.gates.gate.scenarios',
  build: 'dispatcher.gates.gate.build',
  review: 'dispatcher.gates.gate.review',
  docs: 'dispatcher.gates.gate.docs',
};

/** The key of the word each state is said in. */
const GATE_WORDS: Record<DispatcherGate['state'], string> = {
  next: 'dispatcher.gates.state.next',
  live: 'dispatcher.gates.state.live',
  done: 'dispatcher.gates.state.done',
  failed: 'dispatcher.gates.state.failed',
  waiting: 'dispatcher.gates.state.waiting',
};

/** The glyph of a gate at rest in a state that has one: the check a finished step settles with, the cross of one that failed, the warn sign of one that waits on a word. A gate still ahead wears the ring, and the one being worked the house loop. */
const GATE_GLYPHS: Partial<Record<DispatcherGate['state'], string>> = { done: '✓', failed: '✕', waiting: '▲' };

/** The tone a gate's word is said in, for the three states that are not rest. Done and next are plain ink: a finished card is quiet. */
const GATE_TONES: Partial<Record<DispatcherGate['state'], 'info' | 'warn' | 'danger'>> = { live: 'info', waiting: 'warn', failed: 'danger' };

/**
 * THE FOUR GATES OF A PLAN ONE SESSION BUILDS WHOLE: scenarios, build, review and fix, docs, read down as Astrolabe's Steps (the
 * kit's `.ast-step*` paint). A finished gate settles with a check, the one being worked wears the loop, the ones ahead wait
 * faint, and the hairline between their marks is lit as far as the work has got.
 *
 * ONE LINE EACH, THE STATE FIRST. The mark and the word say where the gate stands, never colour alone: `Next`, `Running`, `Done`,
 * `Failed`, `Waiting`. Only the three states that are not rest are toned (running is info, waiting is warn, failed is danger and
 * turns the gate's name with it), so on a quiet card the one gate that needs a look is where the eye lands.
 *
 * THE BOOKS FOLLOW THE WORD: how long the gate's stages ran (`humanizeDuration`; nothing before one has), and `sent back` when the
 * check after it returned the session to it. Its spend ends the line in the columns a task's runs are set in (`spendParts`,
 * `SpendColumns`): tokens for a session on the subscription, a `$` only where a vendor billed (INV-4299), nothing where there is
 * no figure.
 *
 * THE WORK IS ONE PRESS AWAY: a gate that has launched carries the transcript press the board's stage lines carry (the page mark,
 * its words its name, 44 px under a finger), and the press opens that launch's transcript in a dialog over the board. The open
 * transcript is held by the GATE, so a gate sent back shows its newest launch and its running word follows the feed.
 *
 * THE DIALOG HAS ITS OWN HEAD: the gate and the plan, said once and as the dialog's name; `Running` while the launch is still
 * out; and Close, 44 px under a finger, the way out the head owns. The transcript under it draws no header of its own.
 *
 * `data-gate` and `data-gate-state` are the browser harness's handles on a row, `data-gate-read` on its press,
 * `data-gate-transcript` on the open dialog and `data-gate-transcript-close` on its Close.
 *
 * Used by `PlanFace`, in the place of the track, the receipt and the task list, when the plan carries gates.
 */
export function PlanGates({ gates, plan }: { gates: DispatcherGate[]; plan: string }) {
  const { t } = useTranslation();
  // Which gate's transcript is open in the dialog, by the gate's own name, or none. It is the reader's press and cannot be derived.
  // Held as the name and not as the gate: every frame brings new gate objects, and the open transcript has to follow its gate's
  // newest launch and its running word.
  const [reading, setReading] = useState<DispatcherGate['gate'] | null>(null);
  // The id of the dialog's title: the dialog is named by the words its reader sees.
  const titleId = useId();
  const rows = GATE_ORDER.flatMap((name) => gates.filter((gate) => gate.gate === name));
  const read = rows.find((gate) => gate.gate === reading && gate.launch_id !== null) ?? null;
  const readLabel = read === null ? '' : `${t(GATE_NAMES[read.gate])} · ${plan}`;
  const close = t('buttons.close');

  return (
    <>
      <ol className="ast-steps min-w-0" aria-label={t('dispatcher.gates.name', { plan })} data-plan-gates>
        {rows.map((gate) => {
          const name = t(GATE_NAMES[gate.gate]);
          const transcript = t('dispatcher.gates.read', { gate: name });
          const tone = GATE_TONES[gate.state];
          const glyph = GATE_GLYPHS[gate.state];

          return (
            <li key={gate.gate} className="ast-step" data-state={gate.state} data-gate={gate.gate} data-gate-state={gate.state}>
              {/* The step's mark, in the kit's own box: nothing here is a press, so it is a plain span and not the kit's mark button. */}
              <span className="grid size-5 flex-none place-items-center text-muted-foreground" aria-hidden="true">
                {gate.state === 'live' ? (
                  <SignalLoop state="working" signal="secondary" size={12} />
                ) : glyph === undefined ? (
                  <span className="ast-step-ring" />
                ) : (
                  <span className={tone === undefined ? 'ast-step-glyph' : 'ast-step-glyph text-tone-ink'} data-tone={tone}>{glyph}</span>
                )}
              </span>
              {/* The words and the figures share a line while both fit; on a phone the figures drop under the words and keep the
                  row's right edge, so the column of spend still reads down the card. */}
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <div className="ast-step-body flex-1 basis-40">
                  <span className="ast-step-label">{name}</span>
                  <span className="ast-step-detail flex min-w-0 flex-wrap items-baseline gap-x-1.5">
                    <span className={tone === undefined ? undefined : 'text-tone-ink'} data-tone={tone} data-gate-word>
                      {t(GATE_WORDS[gate.state])}
                    </span>
                    {gate.runtime_s >= 1 && <span className="tabular-nums" data-gate-time>· {humanizeDuration(gate.runtime_s)}</span>}
                    {gate.sent_back && <span data-gate-sent-back>· {t('dispatcher.gates.sentBack')}</span>}
                  </span>
                </div>
                <SpendColumns
                  parts={spendParts(gate.cost_usd, gate.tokens_in, gate.tokens_out, gate.tokens, gate.tokens_cache_read)}
                  vendor={gate.paid_vendor}
                />
              </div>
              {gate.launch_id !== null && (
                <Button
                  variant="outline"
                  size="icon"
                  className="size-7 shrink-0 finger:size-11"
                  aria-label={transcript}
                  title={transcript}
                  data-gate-read
                  onClick={() => setReading(gate.gate)}
                >
                  <ScrollText aria-hidden="true" />
                </Button>
              )}
            </li>
          );
        })}
      </ol>

      <Dialog open={read !== null} onOpenChange={(next) => { if (!next) setReading(null); }}>
        <DialogContent
          aria-labelledby={titleId}
          data-gate-transcript={read?.gate}
          className="flex h-[min(92dvh,48rem)] w-[calc(100vw-1rem)] max-w-3xl flex-col overflow-hidden rounded-3xl border-border/80 p-0 shadow-2xl sm:w-[min(94vw,48rem)]"
        >
          {read !== null && read.launch_id !== null ? (
            <>
              {/* The dialog's own head: what is open, said once and as its name; whether it is still being written; and the way
                  out, which closes this dialog and is named for that. The name wraps and is never cut: a finger cannot hover an
                  ellipsis. */}
              <header className="flex min-w-0 flex-none items-center gap-2 border-b border-border py-2 pr-2 pl-4">
                <DialogTitle id={titleId} className="not-sr-only min-w-0 flex-1 text-sm font-medium break-words">{readLabel}</DialogTitle>
                {read.state === 'live' && <Badge as="span" tone="info" className="flex-none">{t(GATE_WORDS.live)}</Badge>}
                <Button
                  variant="ghost"
                  size="icon"
                  className="flex-none finger:size-11"
                  aria-label={close}
                  title={close}
                  data-gate-transcript-close
                  onClick={() => setReading(null)}
                >
                  <X aria-hidden="true" />
                </Button>
              </header>
              <div className="min-h-0 flex-1 scrollbar-thin overflow-y-auto px-4 py-3">
                <SubagentTranscriptView sessionId={null} target={{ kind: 'soul', id: read.launch_id }} running={read.state === 'live'} />
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
