// The written-rules service reads and removes through the shelf door. In a scratch HOME holding a CLAUDE.md and a
// RULES.md shaped like the real ones and no REQUIREMENTS.md, readWrittenRules answers claude, rules, requirements in
// that order (requirements missing, no rules); removeWrittenRule takes out a '## ' section, a paragraph and a bullet
// of several, each leaving the file without exactly that unit's lines at mode 444 and answering the source re-read;
// a second send of a removed id, an id no unit carries and the missing shelf each answer changed and write nothing.
//
// protects: server/modules/rules/written-rules.service.ts, server/modules/rules/rule-units.ts, server/modules/memory-intake/memory-assert.ts, server/shared/rules-types.ts
// writes: none

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const SERVICE = "../../server/modules/rules/written-rules.service.ts";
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

const modeOf = (p: string) => fs.statSync(p).mode & 0o777;
const changed = (answer: any) => answer?.removed === false && answer?.reason === "changed";

runCase(async (t: unknown) => {
  const dir = await scratchDir(t, "written-rules");
  process.env.HOME = dir;
  process.env.DATABASE_PATH = path.join(dir, "auth.db");
  const shelves = path.join(dir, ".claude");
  const claudePath = path.join(shelves, "CLAUDE.md");
  const rulesPath = path.join(shelves, "RULES.md");
  const reqPath = path.join(shelves, "REQUIREMENTS.md");
  fs.mkdirSync(shelves, { recursive: true });
  fs.writeFileSync(claudePath, SECTIONS.join("\n"));
  fs.writeFileSync(rulesPath, ANCHORED.join("\n"));
  let service: any;
  try {
    service = await import(SERVICE);
  } catch (error) {
    return broken("written-rules.service.ts would not load: " + String((error as any)?.message ?? error).split("\n")[0]);
  }
  if (typeof service.readWrittenRules !== "function" || typeof service.removeWrittenRule !== "function") return broken("written-rules.service.ts exports no readWrittenRules and removeWrittenRule");
  const sources = service.readWrittenRules();
  const order = Array.isArray(sources) ? sources.map((s: any) => s.id).join(",") : JSON.stringify(sources);
  if (order !== "claude,rules,requirements") return broken("readWrittenRules answered the sources " + order + ", not claude,rules,requirements");
  const [claude, rules, reqs] = sources;
  if (claude.path !== claudePath || rules.path !== rulesPath || reqs.path !== reqPath) return broken("readWrittenRules read " + [claude.path, rules.path, reqs.path].join(", ") + ", not the scratch HOME's shelves; nothing was removed");
  if (claude.missing !== false || rules.missing !== false) return broken("a present shelf read missing");
  if (reqs.missing !== true || !Array.isArray(reqs.rules) || reqs.rules.length !== 0) return broken("the absent REQUIREMENTS.md read " + JSON.stringify(reqs));
  const shape = claude.rules.map((r: any) => r.title + ":" + r.lines).join("|");
  if (shape !== "First rule:7|Second rule:2|Third:2") return broken("CLAUDE.md read as " + shape + ", not First rule:7|Second rule:2|Third:2");
  if (rules.rules.length !== 5) return broken("RULES.md read " + rules.rules.length + " rules, not 5");
  const keys = Object.keys(claude.rules[0]).sort().join(",");
  if (keys !== "id,lines,text,title") return broken("a written rule carries the keys " + keys + ", not id, lines, text, title");

  const section = claude.rules[1];
  const first = service.removeWrittenRule("claude", section.id);
  if (first?.removed !== true) return broken("removing the ## Second rule section answered " + JSON.stringify(first));
  const titles = (first.source?.rules ?? []).map((r: any) => r.title).join("|");
  if (first.source?.id !== "claude" || titles !== "First rule|Third") return broken("the section's removal answered the source " + first.source?.id + " with " + titles);
  let fault = cutFault("CLAUDE.md after the section's removal", fs.readFileSync(claudePath, "utf8"), pick(SECTIONS, [[1, 12], [17, 20]]));
  if (fault) return broken(fault);
  if (modeOf(claudePath) !== 0o444) return broken("CLAUDE.md landed mode " + modeOf(claudePath).toString(8) + ", not 444");
  const claudeAfter = fs.readFileSync(claudePath, "utf8");
  if (!changed(service.removeWrittenRule("claude", section.id))) return broken("a second send of the removed section's id did not answer changed");
  if (fs.readFileSync(claudePath, "utf8") !== claudeAfter) return broken("a second send of the removed section's id changed CLAUDE.md");

  const paragraph = rules.rules.find((r: any) => typeof r.text === "string" && r.text.startsWith(LONG));
  if (!paragraph) return broken("RULES.md's paragraph rule was not among the units");
  if (service.removeWrittenRule("rules", paragraph.id)?.removed !== true) return broken("removing the paragraph rule did not answer removed");
  fault = cutFault("RULES.md after the paragraph's removal", fs.readFileSync(rulesPath, "utf8"), pick(ANCHORED, [[1, 16], [20, 23]]));
  if (fault) return broken(fault);
  if (modeOf(rulesPath) !== 0o444) return broken("RULES.md landed mode " + modeOf(rulesPath).toString(8) + ", not 444");
  if (!changed(service.removeWrittenRule("rules", paragraph.id))) return broken("a second send of the removed paragraph's id did not answer changed");

  const bullet = rules.rules.find((r: any) => r.title === "Bold title");
  if (!bullet) return broken("RULES.md's bold bullet was not among the units");
  if (service.removeWrittenRule("rules", bullet.id)?.removed !== true) return broken("removing the bold bullet did not answer removed");
  fault = cutFault("RULES.md after the bullet's removal", fs.readFileSync(rulesPath, "utf8"), pick(ANCHORED, [[1, 6], [9, 16], [20, 23]]));
  if (fault) return broken(fault);

  const rulesNow = fs.readFileSync(rulesPath, "utf8");
  if (!changed(service.removeWrittenRule("rules", "000000000000-0"))) return broken("an id no unit carries did not answer changed");
  if (fs.readFileSync(rulesPath, "utf8") !== rulesNow) return broken("an id no unit carries changed RULES.md");
  if (!changed(service.removeWrittenRule("requirements", "000000000000-0"))) return broken("the missing REQUIREMENTS.md did not answer changed");
  if (fs.existsSync(reqPath)) return broken("a removal from the missing REQUIREMENTS.md created it");
  return held("read claude, rules, requirements (missing) in order; removed a section, a paragraph and a bullet of several, each file losing exactly those lines at 444; a resent id, an unknown id and the missing shelf answered changed with nothing written");
});
