/**
 * The kind of each line of a unified diff, decided by where the line sits and not only by how it starts: `---` and
 * `+++` are a file's header only BEFORE that file's first `@@`. Inside a hunk they are a removed line whose own text
 * starts `--` (an SQL or Lua comment, a YAML or Markdown `---`) and an added line whose own text starts `++` (`++i;`).
 *
 * The one rule every diff reader of the app goes through — the git panel's commit stats (parseCommitFiles) and diff
 * view (GitDiffViewer), the server's per-file diff (stripDiffHeaders) and the kit's DiffLines with the chat DiffBlock's
 * counts — so the numbers on a card and the diff drawn under it cannot disagree about which lines changed.
 */
export type DiffLineKind = 'add' | 'remove' | 'hunk' | 'meta' | 'context';

/** `@@ -start[,count] +start[,count] @@` — git leaves a count of 1 out. */
const HUNK_RANGES = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/;
const OMITTED_HUNK_LINE_COUNT = 1;

/** The first characters a line inside a hunk can open with: context, added, removed, and git's `\ No newline` note. */
const HUNK_BODY_PREFIXES = new Set([' ', '+', '-', '\\']);

/**
 * The hunk being read. A header with ranges closes once both sides' lines are spent; a header without them (a
 * hand-written diff in chat, `@@` alone) stays open until a line no hunk can hold, such as the next `diff --git`, or
 * until the next file's `---` / `+++` / `@@` header.
 */
type OpenHunk = { isBounded: true; oldLinesLeft: number; newLinesLeft: number } | { isBounded: false };

/** One kind per line of `lines`, in order. */
export function classifyDiffLines(lines: readonly string[]): DiffLineKind[] {
  const kinds: DiffLineKind[] = [];
  let hunk: OpenHunk | null = null;

  for (const [index, line] of lines.entries()) {
    if (hunk && (!isInsideHunk(hunk, line) || (opensFileHeader(lines, index) && !isSpentByOnePair(hunk)))) hunk = null;

    if (hunk) {
      kinds.push(hunkBodyKind(line));
      spendHunkLine(hunk, line);
      continue;
    }

    const kind = outsideHunkKind(line);
    if (kind === 'hunk') hunk = openHunk(line);
    kinds.push(kind);
  }

  return kinds;
}

/**
 * Whether `lines[index]` opens a file header that ends the hunk before it: a `---` line, then `+++`, then `@@`. A chat
 * fence of several files may have no `diff --git` between them, after a bare `@@` or one whose counts run past its lines;
 * git never puts an `@@` inside a hunk whose counts are not spent, so git's own output reads the same either way.
 */
function opensFileHeader(lines: readonly string[], index: number): boolean {
  return (
    lines[index].startsWith('---') &&
    (lines[index + 1] ?? '').startsWith('+++') &&
    (lines[index + 2] ?? '').startsWith('@@')
  );
}

/**
 * Whether the hunk has exactly one removed and one added line left: a `---`/`+++` pair there is its last change (a
 * `-U0` hunk ending on a `--` removal and a `++` addition, an `@@` straight after), not the next file's header.
 */
function isSpentByOnePair(hunk: OpenHunk): boolean {
  return hunk.isBounded && hunk.oldLinesLeft === 1 && hunk.newLinesLeft === 1;
}

function openHunk(header: string): OpenHunk {
  const ranges = HUNK_RANGES.exec(header);
  if (!ranges) return { isBounded: false };
  return {
    isBounded: true,
    oldLinesLeft: ranges[1] === undefined ? OMITTED_HUNK_LINE_COUNT : Number(ranges[1]),
    newLinesLeft: ranges[2] === undefined ? OMITTED_HUNK_LINE_COUNT : Number(ranges[2]),
  };
}

/** A body line while the hunk's ranges have lines left; once they are spent, only the `\ No newline` note that may follow. */
function isInsideHunk(hunk: OpenHunk, line: string): boolean {
  // A blank line is a context line whose leading space a tool or an editor trimmed.
  const isBodyLine = line === '' || HUNK_BODY_PREFIXES.has(line.charAt(0));
  if (!isBodyLine) return false;
  if (!hunk.isBounded) return true;
  if (hunk.oldLinesLeft > 0 || hunk.newLinesLeft > 0) return true;
  return line.startsWith('\\');
}

function hunkBodyKind(line: string): DiffLineKind {
  if (line.startsWith('+')) return 'add';
  if (line.startsWith('-')) return 'remove';
  return 'context';
}

function spendHunkLine(hunk: OpenHunk, line: string): void {
  if (!hunk.isBounded || line.startsWith('\\')) return;
  if (!line.startsWith('+')) hunk.oldLinesLeft -= 1;
  if (!line.startsWith('-')) hunk.newLinesLeft -= 1;
}

/** Outside a hunk, `+++`/`---` are tested first: there they are a file's header, never a change. */
function outsideHunkKind(line: string): DiffLineKind {
  if (line.startsWith('+++') || line.startsWith('---')) return 'meta';
  if (line.startsWith('diff ') || line.startsWith('index ')) return 'meta';
  if (line.startsWith('@@')) return 'hunk';
  if (line.startsWith('+')) return 'add';
  if (line.startsWith('-')) return 'remove';
  return 'context';
}