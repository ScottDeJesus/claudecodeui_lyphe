/**
 * WHERE BASH ENDS A HEREDOC BODY: CloudCLI's statement of the rule the house's hooks read from hooks/heredoc_reader.py
 * (MAN-10598). This tree cannot import that module, so the rule is written here once more; a change to one is made in both.
 *
 * - The delimiter is any shell word after '<<' / '<<-', its quotes removed: <<'E.X' closes on a line E.X, <<E'O'F on EOF,
 *   <<$'EOF' on EOF (escapes inside $'...' translated).
 * - An unquoted word: each backslash-newline in the body is dropped before a line is compared, so EO\(newline)F closes <<EOF.
 * - A quoted word: body lines are compared as typed. '<<-' drops a line's leading tabs first.
 */

/** '<<' or '<<-', blanks, then one shell word (a quoted part never runs past its line); never the here-string '<<<'. */
const OPENER = /(?<!<)<<(?!<)(-?)[ \t]*((?:\$'(?:[^'\\\n]|\\.)*'|'[^'\n]*'|\$?"(?:[^"\\\n]|\\.)*"|\\.|[^\s;&|()<>'"\\])+)/ys;
/** \NNN (octal), \xHH, \uHHHH and \UHHHHHHHH inside $'...': each the character its digits name. */
const ANSI_C_NUMBERS: ReadonlyArray<readonly [RegExp, number]> = [
  [/^([0-7]{1,3})/, 8],
  [/^x([0-9A-Fa-f]{1,2})/, 16],
  [/^u([0-9A-Fa-f]{1,4})/, 16],
  [/^U([0-9A-Fa-f]{1,8})/, 16],
];
const LARGEST_CODE_POINT = 0x10ffff;
const OCTAL_BYTE_MASK = 0xff;
const CONTROL_MASK = 0x1f;
/** The escapes bash translates inside $'...'; any other escaped character stands for itself. */
const ANSI_C_ESCAPES: Readonly<Record<string, string>> = {
  n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', e: '\x1b', f: '\f', v: '\v',
};
/** What a backslash escapes inside double quotes; before anything else it stays a backslash. */
const DOUBLE_QUOTE_ESCAPES: ReadonlySet<string> = new Set(['$', '\x60', '"', '\\']);

type HeredocOpener = {
  readonly delimiter: string; // the word with its quotes removed
  readonly stripsTabs: boolean; // '<<-': leading tabs are dropped from each body line before it is compared
  readonly quoted: boolean; // part of the word is quoted: bash does not join the body's backslash-newlines
};

/** After one of these a new word starts (a blank or a shell operator). */
const WORD_STARTS = ' \t\n;&|()';

/**
 * The lines of a command that bash reads as commands: every heredoc body, and the line that closes it, left out. A '<<'
 * opens a body only where bash takes it as an operator: outside quotes, a comment and arithmetic ($((...)), ((...))).
 * Inside double quotes a $( ... ) or a backtick span is shell again, so X="$(cat <<'EOF' ...)" opens a body.
 */
export function commandLines(text: string): string[] {
  const lines: string[] = [];
  let openers: HeredocOpener[] = [];
  const nest: string[] = []; // the open contexts, innermost last: ' $' " $( ( and a backtick
  let lineStart = 0;
  let at = 0;
  while (at < text.length) {
    const char = text.charAt(at);
    const inner = nest[nest.length - 1] ?? '';
    if (inner === "$'") {
      // ANSI-C: a backslash escapes, only an unescaped ' closes
      if (char === "'") nest.pop();
      at += char === '\\' ? 2 : 1;
    } else if (inner === "'") {
      if (char === "'") nest.pop();
      at += 1;
    } else if (inner === '"' && !'\\"$`'.includes(char)) {
      at += 1;
    } else if (char === '\\') {
      at += 2;
    } else if (text.startsWith('$((', at)) {
      at = arithmeticEnd(text, at + 1);
    } else if (text.startsWith('$(', at)) {
      nest.push('$(');
      at += 2;
    } else if (char === '"' || char === '`') {
      toggle(nest, char);
      at += 1;
    } else if (inner === '"') {
      at += 1; // a $ inside double quotes that opens nothing
    } else if (text.startsWith("$'", at)) {
      nest.push("$'");
      at += 2;
    } else if (char === "'") {
      nest.push("'");
      at += 1;
    } else if (char === '#' && startsWord(text, at)) {
      const newline = text.indexOf('\n', at);
      at = newline === -1 ? text.length : newline;
    } else if (text.startsWith('((', at) && startsWord(text, at)) {
      at = arithmeticEnd(text, at);
    } else if (char === '(' || char === ')') {
      paren(nest, char);
      at += 1;
    } else if (char === '\n') {
      lines.push(text.slice(lineStart, at));
      at += 1;
      for (const opener of openers) at = resumeAfter(text, at, opener);
      openers = [];
      lineStart = at;
    } else {
      const located = char === '<' ? openerAt(text, at) : null;
      if (located) openers.push(located.opener);
      at = located ? located.end : at + 1;
    }
  }
  if (lineStart < text.length) lines.push(text.slice(lineStart));
  return lines;
}

/** A double quote or a backtick closes the context it opened when that is the innermost one, else opens one. */
function toggle(nest: string[], mark: string): void {
  if (nest[nest.length - 1] === mark) nest.pop();
  else nest.push(mark);
}

/** '(' opens a subshell; ')' closes the innermost subshell or $( ), and is a case pattern's end when none is open. */
function paren(nest: string[], char: string): void {
  if (char === '(') nest.push('(');
  else if (nest[nest.length - 1] === '(' || nest[nest.length - 1] === '$(') nest.pop();
}

type Located = {
  readonly opener: HeredocOpener;
  readonly end: number; // just past the delimiter word
};

function openerAt(text: string, at: number): Located | null {
  OPENER.lastIndex = at;
  const found = OPENER.exec(text);
  return found ? { opener: openerOf(found[1] === '-', found[2] ?? ''), end: at + found[0].length } : null;
}

function startsWord(text: string, at: number): boolean {
  return at === 0 || WORD_STARTS.includes(text.charAt(at - 1));
}

/** Just past the '))' that closes the arithmetic whose '((' stands at 'start', or the end: a '<<' inside is a shift. */
function arithmeticEnd(text: string, start: number): number {
  let depth = 0;
  for (let at = start; at < text.length; at += 1) {
    if (text.charAt(at) === '(') depth += 1;
    if (text.charAt(at) === ')') {
      depth -= 1;
      if (depth === 0) return at + 1;
    }
  }
  return text.length;
}

function openerOf(stripsTabs: boolean, word: string): HeredocOpener {
  const { delimiter, quoted } = quoteRemoved(word);
  return { delimiter, stripsTabs, quoted };
}

/** Where the commands resume after the body that starts at 'start': just past its closing line, or the end of the text. */
function resumeAfter(text: string, start: number, opener: HeredocOpener): number {
  let at = start;
  while (at < text.length) {
    const { line, end } = bodyLine(text, at, !opener.quoted);
    if (closes(line, opener)) return end + 1;
    at = end + 1;
  }
  return text.length;
}

/** The body line that starts at 'start' as bash compares it, and where it ends; 'joins' drops each backslash-newline. */
function bodyLine(text: string, start: number, joins: boolean): { line: string; end: number } {
  if (!joins) {
    const newline = text.indexOf('\n', start);
    const end = newline === -1 ? text.length : newline;
    return { line: text.slice(start, end), end };
  }
  const kept: string[] = [];
  let at = start;
  while (at < text.length && text.charAt(at) !== '\n') {
    if (text.startsWith('\\\n', at)) {
      at += 2;
    } else if (text.charAt(at) === '\\' && at + 1 < text.length) {
      kept.push(text.slice(at, at + 2)); // an escaped backslash joins nothing
      at += 2;
    } else {
      kept.push(text.charAt(at));
      at += 1;
    }
  }
  return { line: kept.join(''), end: at };
}

function closes(line: string, opener: HeredocOpener): boolean {
  return (opener.stripsTabs ? line.replace(/^\t+/, '') : line) === opener.delimiter;
}

/** The delimiter bash makes of a word, and whether any part of it was quoted (a backslash-newline is no quote). */
function quoteRemoved(word: string): { delimiter: string; quoted: boolean } {
  const out: string[] = [];
  let quoted = false;
  let at = 0;
  while (at < word.length) {
    const char = word.charAt(at);
    if (word.startsWith('\\\n', at)) {
      at += 2;
    } else if (char === '\\') {
      out.push(word.slice(at + 1, at + 2));
      quoted = true;
      at += 2;
    } else if (word.startsWith("$'", at)) {
      quoted = true;
      at = ansiCQuoted(word, at + 2, out);
    } else if (word.startsWith('$"', at)) {
      quoted = true;
      at = doubleQuoted(word, at + 2, out);
    } else if (char === "'") {
      const found = word.indexOf("'", at + 1);
      const close = found === -1 ? word.length : found;
      out.push(word.slice(at + 1, close));
      quoted = true;
      at = close + 1;
    } else if (char === '"') {
      quoted = true;
      at = doubleQuoted(word, at + 1, out);
    } else {
      out.push(char);
      at += 1;
    }
  }
  return { delimiter: out.join(''), quoted };
}

function doubleQuoted(word: string, start: number, out: string[]): number {
  let at = start;
  while (at < word.length && word.charAt(at) !== '"') {
    if (word.startsWith('\\\n', at)) {
      at += 2;
    } else if (word.charAt(at) === '\\' && DOUBLE_QUOTE_ESCAPES.has(word.charAt(at + 1))) {
      out.push(word.charAt(at + 1));
      at += 2;
    } else {
      out.push(word.charAt(at));
      at += 1;
    }
  }
  return at + 1;
}

function ansiCQuoted(word: string, start: number, out: string[]): number {
  let at = start;
  while (at < word.length && word.charAt(at) !== "'") {
    if (word.charAt(at) === '\\' && at + 1 < word.length) {
      const { text, next } = ansiCEscape(word, at + 1);
      out.push(text);
      at = next;
    } else {
      out.push(word.charAt(at));
      at += 1;
    }
  }
  return at + 1;
}

/** The character a $'...' escape stands for ('at' is just past its backslash), and where the text resumes. */
function ansiCEscape(word: string, at: number): { text: string; next: number } {
  const rest = word.slice(at);
  for (const [pattern, base] of ANSI_C_NUMBERS) {
    const found = pattern.exec(rest);
    if (found) {
      const value = parseInt(found[1] ?? '0', base);
      const point = base === 8 ? value & OCTAL_BYTE_MASK : Math.min(value, LARGEST_CODE_POINT);
      return { text: String.fromCodePoint(point), next: at + found[0].length };
    }
  }
  if (word.startsWith('c', at) && at + 1 < word.length) {
    return { text: String.fromCharCode(word.charCodeAt(at + 1) & CONTROL_MASK), next: at + 2 };
  }
  const escaped = word.charAt(at);
  return { text: ANSI_C_ESCAPES[escaped] ?? escaped, next: at + 1 };
}
