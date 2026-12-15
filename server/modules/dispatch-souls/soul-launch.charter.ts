/**
 * The Code Mode charter at the head of a brief, and where it ends.
 *
 * The runner puts a charter in front of every brief it carries through Code Mode (`words.head` /
 * `words.charter` in `~/.claude/hooks/plan_runner/code_mode/words.py`, its only home): a tools line, the
 * Search and Execute paragraphs, a Rules list, the helper shapes, optionally a tools catalogue, and one
 * ending paragraph per kind. All of it is the harness speaking to the soul, none of it is the task, so the
 * line the pin and At work name a launch by must come from after it. Reading the charter's words here is the
 * price of the launcher not recording the task line itself; the case `a-code-mode-brief-is-read-as-its-task-line-never-the-tools-preamble`
 * runs the real charters through this file, so a wording that drifts in words.py fails there.
 */

/** A brief opens with the charter exactly when its first paragraph is one of the charter's tools lines. */
const CHARTER_OPENING = /^(You have two tools, |Your file and shell work goes through two tools, )`mcp__cm__search`/;

/** The first words of each kind's ending paragraph (`ENDING` in words.py): the charter's last paragraph, before the catalogue's own. */
const CHARTER_ENDING = [
  /^End the job with `return \{done: true, answer\}`/,
  /^End with `return \{done: true, answer\}`/,
  /^The script writes your design or phase file/,
  /^Docstore rows are written with the `docstore` verb/,
  /^You read and search; file what you find/,
  /^A script's result comes back to you\./,
  /^You are in a conversation with the operator/,
  /^None of your tools changes anything on a node/,
];

/** A tools catalogue's paragraph (`shadow-api: search_jobs({query?}) · …`): the runner may set one between or after the charter's own paragraphs. */
const CATALOGUE_LINE = /^[\w.-]+: \w+\(/;

/** A chat's bare charter (`charter('chats')`) has no ending paragraph and stops at its Rules list. */
const CHARTER_RULES = /^Rules:/;

/** A markdown heading opens the task's own document, so the charter cannot run past one. */
const HEADING = /^#{1,6}\s/;

const PARAGRAPH_BREAK = /\n[ \t]*\n/;

/**
 * The brief's text with its Code Mode charter removed.
 *
 * - No charter at the head: the text itself, unchanged.
 * - A charter whose end lies inside the text: what follows it.
 * - A charter whose end the text does not reach (a head cut short of it): `null`, so the caller reads more.
 *
 * `isWhole` says the text is the whole brief, not the head of a longer one: only then does the end of the
 * text close the charter. A charter that never shows an ending is left in place rather than guessed at.
 */
export function afterCharter(text: string, isWhole: boolean): string | null {
  const paragraphs = text.trimStart().split(PARAGRAPH_BREAK);
  if (!CHARTER_OPENING.test(paragraphs[0] ?? '')) return text;
  const headingAt = paragraphs.findIndex((paragraph) => HEADING.test(paragraph.trimStart()));
  const regionEnd = headingAt >= 0 ? headingAt : paragraphs.length;
  if (headingAt < 0 && !isWhole) return null;
  const region = paragraphs.slice(0, regionEnd);
  const firstEnding = firstIndexMatching(region, CHARTER_ENDING);
  if (firstEnding !== null) return paragraphs.slice(lastOfRun(region, firstEnding) + 1).join('\n\n');
  const rulesAt = firstIndexMatching(region, [CHARTER_RULES]);
  return rulesAt === null ? text : paragraphs.slice(rulesAt + 1).join('\n\n');
}

function firstIndexMatching(paragraphs: string[], patterns: RegExp[]): number | null {
  const index = paragraphs.findIndex((paragraph) => patterns.some((pattern) => pattern.test(paragraph.trimStart())));
  return index >= 0 ? index : null;
}

/** The charter's own paragraphs run on past its first ending through catalogue lines and repeated endings, and stop at the first paragraph that is neither: the task. */
function lastOfRun(paragraphs: string[], start: number): number {
  let last = start;
  while (last + 1 < paragraphs.length) {
    const next = paragraphs[last + 1].trimStart();
    if (!CATALOGUE_LINE.test(next) && !CHARTER_ENDING.some((pattern) => pattern.test(next))) break;
    last += 1;
  }
  return last;
}
