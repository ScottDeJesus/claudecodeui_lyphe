import { useTranslation } from 'react-i18next';

import { Chip } from '@/shared/ui';
import { FINGER_CATCH } from '@/shared/ui/fingerCatch';

/**
 * What the chip draws: this chat's Lean word, and the service's reading for it.
 *
 * UNTIL THE READING ANSWERS, AND WHEN IT CANNOT BE READ, the chip draws from the word alone: `available` true,
 * `running` true, `freedTokens` null. Amber and the refused look each follow an answer that says so, never the
 * lack of one, so a Lean chat opens on its selected chip and not on a warning nothing has given.
 */
export type ComposerLeanChipReading = {
  /** The chat's word: Lean was turned on for this chat. */
  on: boolean;
  /** False only once a reading has answered that the chat's model does not take Lean (it works on Opus and Fable); true before any answer and when the reading fails. False draws the chip refused, whatever the word says. */
  available: boolean;
  /** False only once a reading has answered that Lean's service is not running; true before any answer and when the reading fails. It matters only while the word is on. */
  running: boolean;
  /** Tokens the short forms have freed in this chat; null while nothing has said. */
  freedTokens: number | null;
  /** The chat's second word: finished turns lose their thinking blocks too. */
  dropThinking: boolean;
};

type Props = ComposerLeanChipReading & {
  onToggle: () => void;
  onToggleDropThinking: () => void;
  /** A press while the model does not take Lean. The composer says the model line where it says its other refusals. */
  onRefused: () => void;
};

/**
 * How both chips stand in the strip: drawn at the row's mouse size, as the chips beside them are, and under a
 * finger caught at 44 px by the kit's own catch. The catch reaches 6 px past the chip above and below, and
 * under a finger the strip's rows stand 12 px apart (`finger:gap-y-3` on the row, in ChatComposer), so where
 * the strip wraps a catch stops 6 px short of the presses of the next row.
 */
const PRESS = `h-8 shrink-0 ${FINGER_CATCH}`;

/** `48k` for 48,200. The chip carries a size to glance at; its title carries the count. */
function freedFigure(tokens: number): string {
  if (tokens < 1_000) return String(tokens);
  if (tokens < 999_500) return `${Math.round(tokens / 1_000)}k`;
  return `${(tokens / 1_000_000).toFixed(1)}M`;
}

/**
 * Rendered by chat's ChatComposer in the settings strip, after the DeepSeek switch, on Claude chats: whether
 * this chat's finished turns are kept short in what the model is sent.
 *
 * ONE CHIP, FOUR READINGS, and the title always says the one that holds:
 *  - off: the plain chip, and what Lean does.
 *  - on: selected. Once the chat has freed anything, the figure follows the name and the title counts it.
 *  - refused (the model does not take Lean): `aria-disabled`, never selected whatever the word says, no
 *    figure, and the model line. The press stays in the tab order and is answered by the composer.
 *  - on with its service not running: the warn ring and the warn glyph, because the next message will be
 *    refused. The glyph is the second channel: amber and the accent are one grey to some readers. Under a
 *    finger, which is shown no title, the chip says `service not running` after its name.
 *
 * While Lean is in force a second chip stands after it, Drop thinking. It is drawn only then: on a model
 * that does not take Lean, or with Lean off, there is nothing for it to drop from.
 *
 * The name is the full `Lean context` for a screen reader at every width; below `sm` the chip shows `Lean`.
 */
export default function ComposerLeanChip({
  on,
  available,
  running,
  freedTokens,
  dropThinking,
  onToggle,
  onToggleDropThinking,
  onRefused,
}: Props) {
  const { t, i18n } = useTranslation('chat');

  // In force: the word is on and the model takes it. A word left on from another model selects nothing.
  const active = on && available;
  const down = active && !running;
  // The figure stands only where its sentence is the title. A refused chip's title is the model line.
  const freed = available && freedTokens !== null && freedTokens > 0 ? freedTokens : null;

  const name = t('input.leanContext', { defaultValue: 'Lean context' });
  const title = !available
    ? t('input.leanModelLine', { defaultValue: 'Lean context works on Opus and Fable chats only.' })
    : down
      ? t('input.leanServiceDown', { defaultValue: 'Lean context is on for this chat, but its service is not running.' })
      : freed !== null
        ? t('input.leanFreedTooltip', {
            defaultValue: 'About {{tokens}} tokens freed in this chat',
            tokens: freed.toLocaleString(i18n.language),
          })
        : t('input.leanTooltip', {
            defaultValue: "Finished turns are kept short in what the model is sent; the originals stay in this chat's store.",
          });

  return (
    <>
      <Chip
        size="sm"
        className={PRESS}
        selected={active}
        tone={down ? 'warn' : undefined}
        // Refused, not removed: the chip keeps its place and its focus, and the press is told why.
        busy={!available}
        onClick={available ? onToggle : onRefused}
        ariaLabel={name}
        title={title}
      >
        {down && <span aria-hidden="true" className="text-[10px] leading-none">▲</span>}
        <span className="hidden sm:inline">{name}</span>
        <span className="sm:hidden">{t('input.leanShort', { defaultValue: 'Lean' })}</span>
        {/* A finger is shown no title: there the amber chip says its own words. */}
        {down && (
          <span className="hidden finger:inline">
            · {t('input.leanServiceDownShort', { defaultValue: 'service not running' })}
          </span>
        )}
        {freed !== null && (
          <span className="tabular-nums">
            {t('input.leanFreedFigure', { defaultValue: '≈{{figure}}', figure: freedFigure(freed) })}
          </span>
        )}
      </Chip>

      {active && (
        <Chip
          size="sm"
          className={PRESS}
          selected={dropThinking}
          onClick={onToggleDropThinking}
          title={t('input.leanDropThinkingTooltip', {
            defaultValue: 'Removes thinking blocks from finished turns in what the model is sent.',
          })}
        >
          {t('input.leanDropThinking', { defaultValue: 'Drop thinking' })}
        </Chip>
      )}
    </>
  );
}
