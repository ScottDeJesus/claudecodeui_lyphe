// The written-rules grammar, on two fixed texts and no file. parseUnits(text, null) makes one unit per '## '
// section, ending at its last non-blank line before the next '# '/'## ' (a ~~~ fence's lines are never one);
// parseUnits(text, '## Rules') cuts the anchored region into column-0 bullets and paragraphs, a ``` fence's
// '- ', blank and '## ' lines never a bullet start, a break or the region's end; titles come from the heading, the
// first **bold** run, or the first line cut at 80; ids are sha256(text)[0:12] + '-' + the count of earlier units
// with that text; an absent anchor gives no units. withoutUnit drops exactly the unit's lines, keeps one blank where
// the cut left several, leaves no blank at the end, and keeps every other line byte-identical.
//
// protects: server/modules/rules/rule-units.ts
// writes: none

import { createHash } from "node:crypto";

import { broken, held, runCase } from "../lib/case.mjs";

const UNITS = "../../server/modules/rules/rule-units.ts";
const FENCE = "`".repeat(3);
const TILDES = "~~~";
// CLAUDE.md-shaped (anchor null). Lines, 1-based: sections at 5-11 (a ~~~ fence holding '## ' and '# ' lines), 13-14, 19-20.
const SECTIONS = ["# Global", "", "intro line", "", "## First rule", "", "Body one.", TILDES, "## not a heading", "# nor this", TILDES, "", "## Second rule", "Body two.", "", "", "# Other top", "ignored text", "## Third", "x", ""];
const LONG = "A paragraph rule whose first line runs well past eighty characters, so its title must be cut short.";
// RULES.md-shaped (anchor '## Rules'). Units: bullets 7-8, 9, 10-15 (a fence holding a '- ' line, a blank and a '## ' line), paragraph 17-18, bullet 20 (same text as 9).
const ANCHORED = ["# RULES.md", "", "Preamble that is not a rule.", "", "## Rules", "", "- **Bold title** first bullet", "  continued line", "- second bullet with no bold", "- third bullet:", FENCE, "- inside the fence, not a bullet", "", "## inside the fence, not a heading", FENCE, "", LONG, "Its second line.", "", "- second bullet with no bold", "", "## Next section", "- not in the region", ""];

/** The 1-based lines of a fixture named by inclusive ranges, joined as a file without its trailing newline. */
function pick(lines: string[], ranges: Array<[number, number]>): string {
  const out: string[] = [];
  for (const [from, to] of ranges) for (let n = from; n <= to; n += 1) out.push(lines[n - 1]);
  return out.join("\n");
}

/** A cut text against the lines it must be: null when it holds. Its one trailing newline is the writer's choice. */
function cutFault(label: string, got: unknown, want: string): string | null {
  if (typeof got !== "string") return label + " answered " + JSON.stringify(got) + ", not text";
  if (/\n\n$/.test(got)) return label + " left blank lines at the end of the file";
  const body = got.replace(/\n+$/, "");
  if (body !== want) return label + " answered " + JSON.stringify(body).slice(0, 300) + ", not " + JSON.stringify(want).slice(0, 300);
  return null;
}

/** A title cut from LONG: a prefix of it, at most 80 characters, an ellipsis allowed. */
function longTitleOk(title: unknown): boolean {
  if (typeof title !== "string") return false;
  const bare = title.replace(/…$/, "");
  return bare.length >= 75 && bare.length <= 80 && LONG.startsWith(bare);
}

type Want = [number, number, string | null];

function unitsFault(label: string, lines: string[], units: any, want: Want[]): string | null {
  if (!Array.isArray(units) || units.length !== want.length) {
    return label + " gave " + (Array.isArray(units) ? units.length : JSON.stringify(units)) + " units " + JSON.stringify(Array.isArray(units) ? units.map((u: any) => [u.startLine, u.endLine]) : null) + ", not " + want.length + " " + JSON.stringify(want.map((w) => [w[0], w[1]]));
  }
  const seen = new Map<string, number>();
  for (let i = 0; i < want.length; i += 1) {
    const [from, to, title] = want[i];
    const unit = units[i];
    if (unit.startLine !== from || unit.endLine !== to) return label + " unit " + (i + 1) + " spans " + unit.startLine + "-" + unit.endLine + ", not " + from + "-" + to;
    const text = lines.slice(from - 1, to).join("\n");
    if (unit.text !== text) return label + " unit " + (i + 1) + "'s text is " + JSON.stringify(unit.text).slice(0, 200) + ", not lines " + from + "-" + to;
    if (title === null ? !longTitleOk(unit.title) : unit.title !== title) return label + " unit " + (i + 1) + "'s title is " + JSON.stringify(unit.title) + ", not " + JSON.stringify(title ?? LONG.slice(0, 80));
    const earlier = seen.get(text) ?? 0;
    seen.set(text, earlier + 1);
    const id = createHash("sha256").update(text).digest("hex").slice(0, 12) + "-" + earlier;
    if (unit.id !== id) return label + " unit " + (i + 1) + "'s id is " + JSON.stringify(unit.id) + ", not " + id;
  }
  return null;
}

runCase(async () => {
  let grammar: any;
  try {
    grammar = await import(UNITS);
  } catch (error) {
    return broken("rule-units.ts would not load: " + String((error as any)?.message ?? error).split("\n")[0]);
  }
  if (typeof grammar.parseUnits !== "function" || typeof grammar.withoutUnit !== "function") return broken("rule-units.ts exports no parseUnits and withoutUnit");
  const sectionsText = SECTIONS.join("\n");
  const anchoredText = ANCHORED.join("\n");
  const sections = grammar.parseUnits(sectionsText, null);
  const anchored = grammar.parseUnits(anchoredText, "## Rules");
  const faults = [
    unitsFault("parseUnits(sections, null)", SECTIONS, sections, [[5, 11, "First rule"], [13, 14, "Second rule"], [19, 20, "Third"]]),
    unitsFault("parseUnits(rules, '## Rules')", ANCHORED, anchored, [[7, 8, "Bold title"], [9, 9, "second bullet with no bold"], [10, 15, "third bullet:"], [17, 18, null], [20, 20, "second bullet with no bold"]]),
  ];
  for (const fault of faults) if (fault) return broken(fault);
  const none = grammar.parseUnits(anchoredText, "## Requirements");
  if (!Array.isArray(none) || none.length !== 0) return broken("an anchor the text does not hold gave " + JSON.stringify(none).slice(0, 200) + ", not no units");
  const cuts = [
    cutFault("withoutUnit(sections, Second rule)", grammar.withoutUnit(sectionsText, sections[1]), pick(SECTIONS, [[1, 12], [17, 20]])),
    cutFault("withoutUnit(sections, Third)", grammar.withoutUnit(sectionsText, sections[2]), pick(SECTIONS, [[1, 18]])),
    cutFault("withoutUnit(rules, bullet 9)", grammar.withoutUnit(anchoredText, anchored[1]), pick(ANCHORED, [[1, 8], [10, 23]])),
    cutFault("withoutUnit(rules, paragraph 17-18)", grammar.withoutUnit(anchoredText, anchored[3]), pick(ANCHORED, [[1, 16], [20, 23]])),
  ];
  for (const fault of cuts) if (fault) return broken(fault);
  return held("3 sections and 5 anchored units at their lines, titles and ids (a duplicate's id ends -1), fenced lines never cut, an absent anchor gives none; four withoutUnit cuts keep every other line byte-identical with one blank where several met");
});
