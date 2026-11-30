import { createHash } from 'node:crypto';

/**
 * The grammar that cuts a shelf into removable rules. Pure: it reads no file.
 *
 * Fence lines (a run of three or more ` or ~) and every line between them are never a heading, never
 * a bullet start and never a break between blocks, so a code sample inside a rule stays inside that
 * rule. As in CommonMark, a fence closes only on a bare run of its own character at least as long.
 */

/** One rule of a shelf; lines are 1-based and inclusive. */
export type RuleUnit = { id: string; title: string; text: string; startLine: number; endLine: number };

type Span = { start: number; end: number; title: string }; // 0-based, inclusive

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

type Fence = { char: string; length: number };
const TITLE_MAX_CHARS = 80;
const ID_HASH_CHARS = 12;
const SECTION_PREFIX = '## ';
const BULLET_PREFIX = '- ';
const BOLD_RE = /\*\*(.+?)\*\*/;

/**
 * The rules of `text`. With `anchor` null, one rule per `## ` section; with an anchor, the
 * blocks under that heading, a bullet block cut at each column-0 bullet. A missing anchor: none.
 */
export function parseUnits(text: string, anchor: string | null): RuleUnit[] {
  const lines = text.split('\n');
  const fenced = fenceMask(lines);
  const spans = anchor === null ? sectionSpans(lines, fenced) : anchoredSpans(lines, fenced, anchor);
  return withIds(lines, spans);
}

/**
 * `text` without the unit's lines. Where the cut leaves a run of blank lines one is kept, and blank
 * lines left at the end go; every kept line is byte-identical, so the result only takes lines away.
 */
export function withoutUnit(text: string, unit: RuleUnit): string {
  const endsWithNewline = text.endsWith('\n');
  const lines = (endsWithNewline ? text.slice(0, -1) : text).split('\n');
  const cut = unit.startLine - 1;
  lines.splice(cut, unit.endLine - unit.startLine + 1);
  collapseBlankRunAt(lines, cut);
  while (lines.length > 0 && isBlank(lines[lines.length - 1])) lines.pop();
  if (lines.length === 0) return '';
  return lines.join('\n') + (endsWithNewline ? '\n' : '');
}

function collapseBlankRunAt(lines: string[], at: number): void {
  let first = at;
  while (first > 0 && isBlank(lines[first - 1])) first -= 1;
  let pastLast = at;
  while (pastLast < lines.length && isBlank(lines[pastLast])) pastLast += 1;
  if (pastLast - first > 1) lines.splice(first + 1, pastLast - first - 1);
}

/** True for each line that is a fence line or sits inside a fence. */
function fenceMask(lines: string[]): boolean[] {
  const mask: boolean[] = [];
  let open: Fence | null = null;
  for (const line of lines) {
    const match = FENCE_RE.exec(line);
    if (open === null) {
      open = match === null ? null : { char: match[1][0], length: match[1].length };
      mask.push(match !== null);
      continue;
    }
    mask.push(true);
    if (match !== null && closesFence(open, match[1], match[2])) open = null;
  }
  return mask;
}

function closesFence(open: Fence, run: string, rest: string): boolean {
  return run[0] === open.char && run.length >= open.length && rest.trim() === '';
}

function isBlank(line: string): boolean {
  return line.trim() === '';
}

function isHeadingAt(lines: string[], fenced: boolean[], index: number): boolean {
  if (fenced[index]) return false;
  return lines[index].startsWith('# ') || lines[index].startsWith(SECTION_PREFIX);
}

/** The first heading line at or after `from`, or the line count when there is none. */
function nextHeading(lines: string[], fenced: boolean[], from: number): number {
  let index = from;
  while (index < lines.length && !isHeadingAt(lines, fenced, index)) index += 1;
  return index;
}

function lastNonBlank(lines: string[], from: number, to: number): number {
  let index = to;
  while (index > from && isBlank(lines[index])) index -= 1;
  return index;
}

function sectionSpans(lines: string[], fenced: boolean[]): Span[] {
  const spans: Span[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (fenced[index] || !lines[index].startsWith(SECTION_PREFIX)) continue;
    const end = lastNonBlank(lines, index, nextHeading(lines, fenced, index + 1) - 1);
    spans.push({ start: index, end, title: lines[index].slice(SECTION_PREFIX.length).trimEnd() });
  }
  return spans;
}

function anchoredSpans(lines: string[], fenced: boolean[], anchor: string): Span[] {
  const anchorIndex = lines.findIndex((line, index) => !fenced[index] && line.trimEnd() === anchor);
  if (anchorIndex === -1) return [];
  const regionEnd = nextHeading(lines, fenced, anchorIndex + 1);
  const spans: Span[] = [];
  let index = anchorIndex + 1;
  while (index < regionEnd) {
    if (!fenced[index] && isBlank(lines[index])) {
      index += 1;
      continue;
    }
    let blockEnd = index;
    while (blockEnd + 1 < regionEnd && (fenced[blockEnd + 1] || !isBlank(lines[blockEnd + 1]))) blockEnd += 1;
    spans.push(...cutBlock(lines, fenced, index, blockEnd));
    index = blockEnd + 1;
  }
  return spans;
}

/** A bullet block cut at every column-0 bullet; any other block whole. */
function cutBlock(lines: string[], fenced: boolean[], start: number, end: number): Span[] {
  if (!lines[start].startsWith(BULLET_PREFIX)) return [toSpan(lines, start, end)];
  const spans: Span[] = [];
  let pieceStart = start;
  for (let index = start + 1; index <= end; index += 1) {
    if (fenced[index] || !lines[index].startsWith(BULLET_PREFIX)) continue;
    spans.push(toSpan(lines, pieceStart, index - 1));
    pieceStart = index;
  }
  spans.push(toSpan(lines, pieceStart, end));
  return spans;
}

function toSpan(lines: string[], start: number, end: number): Span {
  const body = lines.slice(start, end + 1).join('\n');
  const bold = BOLD_RE.exec(body)?.[1];
  const first = lines[start].startsWith(BULLET_PREFIX) ? lines[start].slice(BULLET_PREFIX.length) : lines[start];
  return { start, end, title: (bold ?? first).trimEnd().slice(0, TITLE_MAX_CHARS) };
}

function withIds(lines: string[], spans: Span[]): RuleUnit[] {
  const seen = new Map<string, number>();
  return spans.map((span) => {
    const text = lines.slice(span.start, span.end + 1).join('\n');
    const earlier = seen.get(text) ?? 0;
    seen.set(text, earlier + 1);
    const hash = createHash('sha256').update(text).digest('hex').slice(0, ID_HASH_CHARS);
    return { id: `${hash}-${earlier}`, title: span.title, text, startLine: span.start + 1, endLine: span.end + 1 };
  });
}
