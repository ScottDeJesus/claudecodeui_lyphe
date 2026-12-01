// protects: server/modules/compaction/compaction-facts.ts, server/shared/types.ts
// writes: none
// What the compaction keeps of the call-lines pass (compaction-call-lines, seam D): readVerbSuccess reads the verb's
// json.lines into callLines, and a lines object that cannot be read never makes a success unreadable; factsOf carries the
// five into the record's facts, null when the verb said none. A seed of five blocks reads whole.
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const MODULE = path.join(ROOT, "server/modules/compaction/compaction-facts.ts");
const BASE = { seed: ["the summary", "the operators", "the tail"], model: "claude-sonnet-4-5", served: ["claude-sonnet-4-5"], effort: "low", chunks: 1, tokens_in: 1200, tokens_out: 300 };
const GOOD = { calls: 12, written: 10, carried: 8, carried_tokens: 1500, duration_ms: 31000, asks: 2, skipped: [] };
const WANT = { calls: 12, written: 10, carried: 8, carriedTokens: 1500, ms: 31000 };
const FIVE = ["callLinesCalls", "callLinesWritten", "callLinesCarried", "callLinesCarriedTokens", "callLinesMs"];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

runCase(async () => {
  let mod: any;
  try { mod = await import(pathToFileURL(MODULE).href); }
  catch (e: any) { return cannotRun("compaction-facts.ts would not load: " + String(e?.message ?? e).split("\n")[0]); }
  if (typeof mod.readVerbSuccess !== "function" || typeof mod.factsOf !== "function") return cannotRun("compaction-facts.ts exports no readVerbSuccess and factsOf");
  const wrong: string[] = [];
  const good = mod.readVerbSuccess({ ...BASE, lines: GOOD });
  if (good === null) wrong.push("a success carrying a readable lines object read as no success");
  else if (!same(good.callLines, WANT)) wrong.push("a readable lines object read as callLines " + JSON.stringify(good.callLines) + ", not " + JSON.stringify(WANT));
  const malformed: Array<[string, unknown]> = [
    ["a count given as a word", { ...GOOD, written: "ten" }],
    ["a negative count", { ...GOOD, carried_tokens: -1 }],
    ["duration_ms missing", { calls: 12, written: 10, carried: 8, carried_tokens: 1500 }],
    ["lines as a string", "12 calls"],
    ["lines as a list", [12, 10, 8, 1500, 31000]],
    ["lines null", null],
  ];
  for (const [label, lines] of malformed) {
    const read = mod.readVerbSuccess({ ...BASE, lines });
    if (read === null) wrong.push(label + ": the whole success became unreadable");
    else if (read.callLines !== null) wrong.push(label + ": callLines read " + JSON.stringify(read.callLines) + ", not null");
  }
  const none = mod.readVerbSuccess({ ...BASE });
  if (none === null || none.callLines !== null) wrong.push("a success with no lines key did not read with callLines null");
  const fiveBlocks = mod.readVerbSuccess({ ...BASE, seed: ["s", "p", "o", "c", "t"], lines: GOOD });
  if (fiveBlocks === null || fiveBlocks.seed.length !== 5) wrong.push("a seed of five blocks did not read whole");
  if (good) {
    const facts = mod.factsOf(good, "manual", 90000);
    if (!same(FIVE.map((k) => facts[k]), [12, 10, 8, 1500, 31000])) wrong.push("factsOf carried " + JSON.stringify(Object.fromEntries(FIVE.map((k) => [k, facts[k]]))));
  }
  if (none) {
    const facts = mod.factsOf(none, "manual", null);
    if (!FIVE.every((k) => k in facts && facts[k] === null)) wrong.push("factsOf of a success with no lines carried " + JSON.stringify(Object.fromEntries(FIVE.map((k) => [k, facts[k]]))) + ", not five nulls");
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("lines read as " + JSON.stringify(WANT) + " and carried as the five facts; six unreadable shapes and no key each read callLines null with the success intact; a five-block seed read whole");
});
