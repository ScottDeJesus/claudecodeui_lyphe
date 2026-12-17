// protects: server/modules/providers/list/claude/claude-model-options.ts, server/modules/providers/index.ts
// writes: none
//
// leanModelAllowed(model) is the one rule for which chats Lean serves: true when the model id's family (identityOf, with any [1m]
// suffix removed) is opus or fable, false for every other family and for an empty id. It is exported from claude-model-options.ts
// and through the providers barrel.
//
// Pure: called on made-up ids; the barrel is read as text.

import { readFileSync } from "node:fs";
import { broken, held, runCase } from "../lib/case.mjs";

const OPTIONS = "../../server/modules/providers/list/claude/claude-model-options.ts";
const BARREL = new URL("../../server/modules/providers/index.ts", import.meta.url);

runCase(async () => {
  let allowed: any;
  try {
    allowed = (await import(OPTIONS)).leanModelAllowed;
  } catch (error) {
    return broken(`claude-model-options.ts will not load: ${String((error as Error)?.message ?? error).split("\n")[0]}`);
  }
  if (typeof allowed !== "function") return broken("claude-model-options.ts exports no leanModelAllowed");
  const wrong: string[] = [];
  const yes = ["opus", "opus[1m]", "claude-opus-4-7", "claude-opus-4-7[1m]", "CLAUDE-OPUS-4-5", "fable", "fable[1m]", "claude-fable-5-1", "claude-fable-5-1[1m]"];
  const no = ["sonnet", "sonnet[1m]", "claude-sonnet-5-5", "claude-sonnet-4-5[1m]", "haiku", "claude-haiku-4-5-20251001", "claude", "", "opusx", "my-opus-fork"];
  for (const id of yes) if (allowed(id) !== true) wrong.push(`${JSON.stringify(id)} was not allowed`);
  for (const id of no) if (allowed(id) !== false) wrong.push(`${JSON.stringify(id)} was allowed or not a boolean (${JSON.stringify(allowed(id))})`);

  const barrel = readFileSync(BARREL, "utf8");
  if (!/export\s*\{[^}]*\bleanModelAllowed\b[^}]*\}\s*from\s*['"]\.\/list\/claude\/claude-model-options\.js['"]/.test(barrel)) wrong.push("the providers barrel does not export leanModelAllowed from claude-model-options");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held(`${yes.length} Opus and Fable ids (with and without [1m]) are allowed, ${no.length} others are not, and the providers barrel exports the rule`);
});