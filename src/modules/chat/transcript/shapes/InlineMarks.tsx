import { Fragment, useContext } from 'react';
import type { ReactNode } from 'react';
import { ExternalLinkIcon, FileTextIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { usePaletteOps } from '@/modules/command-palette';
import { ChipsSuppressedContext } from '@/modules/chat/transcript/shapes/chipContext';
import { FILE_REF_SCAN, parseFileRef, previewKindOf } from '@/modules/chat/transcript/shapes/detect';
import { FilePreviewFrame } from '@/modules/chat/transcript/shapes/FilePreview';
import { useFilePreview } from '@/modules/chat/transcript/shapes/useFilePreview';

/**
 * The chip's catch under a finger. A button is one box however its words wrap, so the catch is its own `::before`: as wide
 * as the chip and at least 44px tall, anchored at the chip's top and grown downward, and the line it stands on is not raised.
 * Anchored, not centred, because chips stand on following lines: a catch that reached up would lie over the chip above, and
 * this one ends where the chip below is drawn (`relative` puts each chip over the catch of the one before it).
 */
const CHIP_CATCH =
  "finger:relative finger:before:absolute finger:before:left-0 finger:before:top-0 finger:before:size-full finger:before:min-h-11 finger:before:min-w-11 finger:before:content-['']";

type FileChipProps = {
  path: string;
  /** The line the reference named, or null when it named none — never 0, which is not a line. */
  line: number | null;
  /** What the author wrote, verbatim: `src/a.ts:12`, suffix included. The chip never re-spells it. */
  children: ReactNode;
  /**
   * What to draw instead where a chip may not go (see `ChipsSuppressedContext`): the inline code
   * span, for a reference written in backticks. Defaults to `children`, the author's bare text.
   */
  plain?: ReactNode;
  /** What the file is, when the author said so (`![alt](path)`) — the preview's label. */
  alt?: string;
};

/**
 * A file reference the reader can click, opening the Files tab at the line it names.
 *
 * Used by `linkifyChildren` below for a reference sitting in prose, and by `code/InlineCode.tsx`
 * for one written as a whole inline code span. Both reach it only after `detect.ts` said yes, so
 * this component decides nothing: it draws what it was handed and forwards the line.
 *
 * A real `<button>`, not `Chip` and not an `<a>`. `Chip` with a click announces `aria-pressed`,
 * which tells a screen reader this is a toggle it can leave on; opening a file is an act, not a
 * state. An `<a>` would need an href, and the only one available is the bare path — which a
 * middle-click would open as a page of this app that does not exist. The look is the inline code
 * span's shape (border, rounded, mono), inked in `text-accent-ink` so it reads as the one span in
 * the sentence that does something. The fill is `bg-card`, not the code span's `bg-muted`: the
 * accent ink on the muted fill measures 4.49:1 in light, under AA, and 5.1:1 on the card.
 *
 * `data-line` is written only when there IS a line. An empty attribute would read back as `0`
 * through `Number()`, which is exactly the "opens at line 0" failure the chip must never have.
 *
 * Inside a link, a heading or a table header it draws `plain` instead: those are controls or labels
 * already, and a button inside one is a click that fires twice.
 *
 * **A picture or a PDF is previewed under its chip, and the chip folds the preview.** Once the
 * preview has loaded (`useFilePreview`), a click on the chip folds or unfolds it — the reader asked
 * for the reference itself to be the switch — and opening the file moves to a small button beside
 * the chip, which stays there while the preview is folded and is never drawn over the preview. Until
 * the preview loads, and when it never does, the chip opens the file as every other chip does, so a
 * chip is never a button that does nothing.
 *
 * **A picture outside the project** (`/tmp/shot.png`) is previewed from the copy a `Read` in this chat
 * returned, when there is one; when there is none and the file tree would refuse the path (it is outside the
 * project and the workspace root), no read is made and, once every page of the chat is loaded, a muted line
 * under the chip says the image is outside the project, with its path.
 */
export function FileChip({ path, line, children, plain, alt }: FileChipProps) {
  const { t } = useTranslation('chat');
  const { openFileReference } = usePaletteOps();
  const suppressed = useContext(ChipsSuppressedContext);
  const { preview, collapsed, toggle, outsideImage } = useFilePreview(path, previewKindOf(path) !== null && !suppressed);
  if (suppressed) return <>{plain ?? children}</>;
  const open = () => openFileReference(path, line ?? undefined);
  const openLabel = t('shapes.openFile', { path: line === null ? path : `${path}:${line}` });
  const label = preview ? t(collapsed ? 'shapes.expandFile' : 'shapes.collapseFile', { path }) : openLabel;

  const chip = (
    <button
      type="button"
      data-shape="chip"
      data-collapsed={preview ? String(collapsed) : 'false'}
      data-file-chip=""
      data-path={path}
      data-line={line ?? undefined}
      data-preview-toggle={preview ? '' : undefined}
      aria-expanded={preview ? !collapsed : undefined}
      title={label}
      aria-label={label}
      onClick={preview ? toggle : open}
      className={`inline max-w-full cursor-pointer rounded-md border border-border/70 bg-card px-1.5 py-0.5 text-left align-baseline font-mono text-[0.875em] text-accent-ink [overflow-wrap:anywhere] hover:border-accent-ink/50 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring ${CHIP_CATCH}`}
    >
      <FileTextIcon aria-hidden="true" className="mr-1 inline-block h-[1em] w-[1em] align-[-0.125em]" />
      {children}
    </button>
  );
  if (!preview) {
    return outsideImage ? (
      <>
        {chip}
        {/* The picture lives outside the project, where the file tree refuses it, and no `Read` in this chat returned it:
            the chip keeps the name and this says why there is no picture. Muted tokens, no colour of its own; `font-sans`
            because the prose's display serif is cramped at this size and the path is the part that must stay readable. */}
        <span data-outside-image="" className="mt-1 block font-sans text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t('shapes.imageOutsideProject', { path })}
        </span>
      </>
    ) : chip;
  }
  return (
    <>
      {chip}
      <button
        type="button"
        data-preview-open=""
        title={openLabel}
        aria-label={openLabel}
        onClick={open}
        className="ml-0.5 inline-flex h-[1.6em] w-[1.6em] items-center justify-center rounded-md align-middle text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring finger:relative finger:before:absolute finger:before:left-0 finger:before:top-[calc((100%_-_2.75rem)_/_2)] finger:before:size-11 finger:before:content-['']"
      >
        <ExternalLinkIcon aria-hidden="true" className="h-[0.9em] w-[0.9em]" />
      </button>
      {collapsed ? null : <FilePreviewFrame path={path} kind={preview.kind} url={preview.url} alt={alt} />}
    </>
  );
}

type ColorSwatchProps = {
  /** The colour, exactly as `parseHexColor` returned it. It is the author's, painted as data. */
  color: string;
  /** The inline code span showing the colour's text, drawn by `InlineCode` as it always was. */
  children: ReactNode;
};

/**
 * A hex colour in inline code, with a chip of that colour painted in front of its text.
 *
 * Used by `code/InlineCode.tsx` and nothing else. The code span is passed in whole rather than
 * rebuilt here, so the text keeps today's face to the byte and the swatch is the only addition.
 *
 * The fill is the one colour under `shapes/` that is not a token, and it cannot be: it is the
 * value the author wrote, arriving as data through `style`, never as a literal in this source. The
 * border IS a token, so a white swatch on the light page and a black one on the dark page still
 * show an edge instead of a hole in the sentence.
 */
export function ColorSwatch({ color, children }: ColorSwatchProps) {
  return (
    <span data-shape="swatch" data-collapsed="false" className="inline-flex items-baseline gap-1 whitespace-nowrap">
      <span
        data-swatch-color={color}
        aria-hidden="true"
        className="inline-block h-[0.85em] w-[0.85em] shrink-0 self-center rounded-sm border border-border"
        style={{ backgroundColor: color }}
      />
      {children}
    </span>
  );
}

type KeyCapsProps = {
  /** The keys in the order they are pressed, canonically spelled by `parseKeyCombo`. */
  keys: string[];
};

/**
 * A keyboard shortcut drawn as keycaps: one `<kbd>` per key inside one `<kbd>` for the whole.
 *
 * Used by `code/InlineCode.tsx` and nothing else. The nesting is HTML's own way of writing a key
 * COMBINATION, so assistive technology reads one input made of several keys. The `+` between them
 * is real text rather than decoration — "Ctrl + C" is what a person should hear, and a copy of
 * the sentence should paste as the shortcut, not as `CtrlC`.
 */
export function KeyCaps({ keys }: KeyCapsProps) {
  return (
    <kbd data-shape="keys" data-collapsed="false" className="inline-flex flex-wrap items-baseline gap-0.5 font-sans">
      {keys.map((key, index) => (
        <Fragment key={index}>
          {index > 0 && <span className="text-[0.8em] text-muted-foreground">+</span>}
          <kbd className="rounded border border-b-2 border-border bg-muted px-1.5 py-px font-mono text-[0.8em] leading-snug text-foreground">
            {key}
          </kbd>
        </Fragment>
      ))}
    </kbd>
  );
}

/**
 * One plain string with every file reference in it replaced by a `FileChip`, or the SAME string
 * back when it holds none — returning the input unchanged is what keeps a paragraph without a
 * path byte-identical, and saves the reconciler an array it would otherwise have to diff.
 *
 * `FILE_REF_SCAN` carries the `g` flag, and `matchAll` is on its list of safe methods: it clones
 * the regex, so no `lastIndex` survives from one string to the next. Every hit is re-read through
 * `parseFileRef`, the same grammar's whole-text form, for its path and line; a hit it declines
 * stays text, so the two readers can never disagree on screen.
 */
function linkifyString(text: string, keyPrefix: string): ReactNode {
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const match of text.matchAll(FILE_REF_SCAN)) {
    const ref = parseFileRef(match[0]);
    if (!ref || match.index === undefined) continue;
    if (match.index > cursor) parts.push(text.slice(cursor, match.index));
    parts.push(
      <FileChip key={`${keyPrefix}-${match.index}`} path={ref.path} line={ref.line}>
        {match[0]}
      </FileChip>
    );
    cursor = match.index + match[0].length;
  }
  if (parts.length === 0) return text;
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

/**
 * Turns every `path/to/file.ext:line` sitting in a block's PLAIN TEXT into a file chip.
 *
 * Its only caller is `elements/inlineText.tsx`'s `renderInline`, the one seam through which a
 * paragraph, a list item, a table cell and the two list shapes that redraw their rows post-process
 * their rendered inline content. Never a heading, never a table header cell, never a fence: none of
 * those reaches that seam.
 *
 * ONLY strings are split. Every element child — a bold, a link, an inline code span, a math span —
 * is handed back as the very same element, same key, same props, never cloned and never walked
 * into. That is what keeps `**bold**` bold and a key on every child, and it is also why a path
 * inside a markdown link stays the link the `a` override drew instead of becoming a chip inside a
 * link. A path inside `**bold**` therefore stays text: a missed chip costs nothing, a rebuilt
 * element can cost the author's formatting.
 *
 * With no hit anywhere it returns `children` itself, not a copy.
 *
 * It lives beside the components because the plan's interface names this file as its home, and it
 * is the one non-component export here: the lint rule below guards Fast Refresh, and the only cost
 * of waiving it is a full reload, in development, when this file is edited.
 */
// oxlint-disable-next-line react/only-export-components
export function linkifyChildren(children: ReactNode): ReactNode {
  if (typeof children === 'string') return linkifyString(children, 'chip');
  if (!Array.isArray(children)) return children;

  let changed = false;
  const next = children.map((child, index) => {
    if (typeof child !== 'string') return child;
    const linked = linkifyString(child, `chip-${index}`);
    if (linked === child) return child;
    changed = true;
    // One keyed Fragment where the string was, so the array keeps one entry per original child
    // and every sibling element keeps the position — and the key — react-markdown gave it.
    return <Fragment key={`linkified-${index}`}>{linked}</Fragment>;
  });
  return changed ? next : children;
}
