// protects: server/modules/dispatcher/dispatcher-card.reader.ts, server/shared/types.ts, src/shared/types.ts
// writes: none
// A card of the feed carries `single`, the chain record's pick as the house sends it (report_cards), read tolerantly like `posture`:
// absent or null reads null (a card that is not a single-session walk, or a build older than the key), a pick reads back whole with
// its effort null kept, and a value that is not an object is refused by name. The card is a fixture of this case; nothing is read.

import { broken, held, runCase } from "../lib/case.mjs";

const CARD = {
  board: "b-1", card: "c-2", title: "cases sweep --suite . refuses the relative path", state: "walking", flow: "bug",
  part: "whole", sorted_by: "jev", confidence: 0.93, hold: null, waits_on: null, waited_days: null, rides_as: null,
  chain_id: "chain-card-b-1-c-2-20261119-000000-abcd",
  cases: [{ suite: "/home/lyphe/.claude", name: "a-relative-suite-path-is-refused-naming-an-absolute-one", word: "broken" }],
  stages: [{ name: "diagnose", soul: "asclepius", launch_id: "dispatch-asclepius-20261119-000000-aaaa", status: "done", verdict: null, cost_usd: 0.42, tokens_in: 1200, tokens_out: 340 }],
};
const firstLine = (error: unknown): string => String((error as Error)?.message ?? error).split("\n")[0];
const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));

runCase(async () => {
  const reader: any = await import("../../server/modules/dispatcher/dispatcher-card.reader.ts");
  const wrong: string[] = [];
  const read = (card: unknown, label: string): any => { try { return reader.cardOf(card); } catch (error) { wrong.push(label + " refused: " + firstLine(error)); return null; } };
  const bare: any = { ...CARD };
  const a = read(bare, "a card without the key");
  if (a && a.single !== null) wrong.push("a card without the key reads single " + JSON.stringify(a.single));
  if (a && (a.card !== CARD.card || a.stages.length !== 1 || a.cases.length !== 1)) wrong.push("the card's other fields moved: " + JSON.stringify([a.card, a.stages.length, a.cases.length]));
  const b = read({ ...CARD, single: null }, "a card with a null single");
  if (b && b.single !== null) wrong.push("a null single reads " + JSON.stringify(b.single));
  for (const pick of [
    { by: "auto", model: "fable", effort: "xhigh", files: 41, at: 38 },
    { by: "row", model: "opus", effort: null, files: 5, at: 38 },
  ]) {
    const c = read({ ...CARD, single: pick }, "a card with the pick " + pick.by);
    if (c && canon(c.single) !== canon(pick)) wrong.push("pick " + JSON.stringify(pick) + " reads " + JSON.stringify(c.single));
  }
  let refused = "";
  try { reader.cardOf({ ...CARD, single: "oops" }); } catch (error) { refused = firstLine(error); }
  if (refused === "") wrong.push("a single that is a string was read, not refused");
  else if (!/single/.test(refused)) wrong.push("a single that is a string was refused without naming it: " + refused);
  if (wrong.length > 0) return broken(wrong.slice(0, 3).join("; "));
  return held("a card reads single null when absent or null, each of two picks reads back whole (effort null kept), and a string single is refused naming single");
});
