// protects: server/modules/providers/list/claude/claude-runtime.provider.js
// writes: none
// A process substitution runs a second command as surely as `;` does: `git diff <(rm -rf x) /dev/null` runs the rm.
// A remembered `Bash(<prefix>:*)` rule must not cover it, so the runtime matcher (lifted from the provider file) answers
// false for a command holding `<(` or `>(`.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PROVIDER = "server/modules/providers/list/claude/claude-runtime.provider.js";

/** The text of a top-level `function NAME(` declaration, braces counted, or null. */
function functionText(text: string, name: string): string | null {
  const m = new RegExp("^(?:export\\s+)?(?:async\\s+)?function\\s+" + name + "\\s*\\(", "m").exec(text);
  if (!m) return null;
  const open = text.indexOf("{", text.indexOf(")", m.index));
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return text.slice(m.index, i + 1).replace(/^export\s+/, "");
  }
  return null;
}

/** The runtime's own matcher, lifted from the provider file with the one-line constants and functions it names. */
function loadMatcher(): ((entry: unknown, toolName: unknown, input: unknown) => boolean) | string {
  const text = readFileSync(path.join(ROOT, PROVIDER), "utf8");
  const fn = functionText(text, "matchesToolPermission");
  if (!fn) return `${PROVIDER} holds no top-level function matchesToolPermission`;
  const parts: string[] = [];
  const seen = new Set(["matchesToolPermission"]);
  const pull = (body: string) => {
    for (const m of text.matchAll(/^(?:export\s+)?(?:const|let)\s+(\w+)\s*=[^\n]*;\s*$/gm)) {
      if (!seen.has(m[1]) && new RegExp("\\b" + m[1] + "\\b").test(body)) { seen.add(m[1]); parts.push(m[0].replace(/^export\s+/, "")); }
    }
    for (const m of text.matchAll(/^(?:export\s+)?function\s+(\w+)\s*\(/gm)) {
      if (!seen.has(m[1]) && new RegExp("\\b" + m[1] + "\\s*\\(").test(body)) {
        seen.add(m[1]);
        const t = functionText(text, m[1]);
        if (t) { parts.push(t); pull(t); }
      }
    }
  };
  pull(fn);
  try {
    return new Function(parts.join("\n") + "\n" + fn + "\nreturn matchesToolPermission;")();
  } catch (error) {
    return `matchesToolPermission would not load out of ${PROVIDER}: ${String((error as Error).message).split("\n")[0]}`;
  }
}


const ASKS: Array<[string, string]> = [
  ["Bash(git diff:*)", "git diff <(rm -rf /tmp/x) /dev/null"],
  ["Bash(ls:*)", "ls >(sh -s) /tmp"],
  ["Bash(cat:*)", "cat <(id)"],
];

runCase(async () => {
  const match = loadMatcher();
  if (typeof match === "string") return broken(match);
  const wrong = ASKS.filter(([e, c]) => match(e, "Bash", { command: c }) !== false).map(([e, c]) => `${e} matches ${JSON.stringify(c)}`);
  if (wrong.length) return broken(`${PROVIDER}: ${wrong.length} of ${ASKS.length} process substitutions allowed — ${wrong.join("; ")}`);
  return held(`${PROVIDER}: none of ${ASKS.length} process substitutions matches its remembered rule`);
});
