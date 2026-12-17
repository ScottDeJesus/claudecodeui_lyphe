// protects: server/modules/dispatcher/dispatcher-plan.reader.ts, server/modules/dispatcher/dispatcher-card.reader.ts, server/modules/dispatcher/dispatcher-single.reader.ts, server/shared/types.ts
// writes: none
//
// THE SCREENS READ WHAT THE HOUSE SENDS (single-session-builds, S12). A plan and a card of `dispatcher status --json` run through the lane's
// readers: a document older than the keys (single, gates) reads single null and gates null, never a refusal; a plan carrying a single
// object (files, pick) and four gates reads them whole; a gate whose state is not one of the five words (next, live, done, failed, waiting)
// is refused by name. A card's `single` reads the same pick or null. Read-only: the dispatcher's own show document is the fixture.

import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const PICK = { by: "auto", model: "fable", effort: "xhigh", files: 41, at: 38 };
const GATE = (gate: string, state: string) => ({ gate, state, launch_id: null, sent_back: false, runtime_s: 0, cost_usd: 0, paid_vendor: null, tokens: 0, tokens_in: 0, tokens_out: 0, tokens_cache_read: null });
const GATES = [GATE("scenarios", "done"), GATE("build", "live"), GATE("review", "next"), GATE("docs", "next")];

runCase(async () => {
  const ran = spawnSync(path.join(os.homedir(), ".claude", "scripts", "dispatcher"), ["status", "--json"], { encoding: "utf8", timeout: 90000, maxBuffer: 256 * 1024 * 1024 });
  let doc: any;
  try { doc = JSON.parse(String(ran.stdout)); } catch { return cannotRun("dispatcher status --json did not answer a JSON document (exit " + ran.status + ")"); }
  if (!Array.isArray(doc.plans) || doc.plans.length === 0) return cannotRun("the dispatcher document holds no plan to read");
  let readers: any;
  try { readers = await import("../../server/modules/dispatcher/dispatcher-plan.reader.ts"); }
  catch (e: any) { return cannotRun("the plan reader would not load: " + String(e?.message ?? e).split("\n")[0]); }
  const cards = await import("../../server/modules/dispatcher/dispatcher-card.reader.ts");
  const base = doc.plans.find((p: any) => !p.single && !p.gates) ?? doc.plans[0];
  const copy = () => JSON.parse(JSON.stringify(base));
  const wrong: string[] = [];

  const bare = copy(); delete bare.single; delete bare.gates;
  try {
    const plan = readers.planOf(bare);
    if (plan.single !== null || plan.gates !== null) wrong.push("a plan with no single or gates key read single " + JSON.stringify(plan.single) + " and gates " + JSON.stringify(plan.gates) + ", not null and null");
  } catch (e: any) { wrong.push("a plan with no single or gates key was refused: " + String(e?.message ?? e).slice(0, 120)); }

  const full = copy(); full.single = { files: 41, pick: PICK }; full.gates = GATES;
  try {
    const plan = readers.planOf(full);
    if (JSON.stringify(plan.single) !== JSON.stringify({ files: 41, pick: PICK })) wrong.push("a plan's single read " + JSON.stringify(plan.single) + ", not the object the document carried");
    if (JSON.stringify(plan.gates) !== JSON.stringify(GATES)) wrong.push("a plan's four gates read " + JSON.stringify(plan.gates)?.slice(0, 160) + ", not the four the document carried");
  } catch (e: any) { wrong.push("a plan carrying single and four gates was refused: " + String(e?.message ?? e).slice(0, 120)); }

  const before = copy(); before.single = { files: 3, pick: null }; before.gates = GATES;
  try { if (readers.planOf(before).single?.pick !== null) wrong.push("a single with no pick yet did not read pick null"); }
  catch (e: any) { wrong.push("a single before its launch (pick null) was refused: " + String(e?.message ?? e).slice(0, 120)); }

  const bogus = copy(); bogus.single = { files: 3, pick: null }; bogus.gates = [GATE("scenarios", "sleeping"), ...GATES.slice(1)];
  let said = "";
  try { readers.planOf(bogus); } catch (e: any) { said = String(e?.message ?? e); }
  if (!/state|gate/.test(said)) wrong.push("a gate in state sleeping was " + (said ? "refused without naming it: " + said.slice(0, 100) : "drawn, not refused"));

  const card = Array.isArray(doc.cards) ? doc.cards[0] : undefined;
  if (card) {
    const bareCard = JSON.parse(JSON.stringify(card)); delete bareCard.single;
    const pickCard = JSON.parse(JSON.stringify(card)); pickCard.single = PICK;
    try {
      if (cards.cardOf(bareCard).single !== null) wrong.push("a card with no single key did not read single null");
      if (JSON.stringify(cards.cardOf(pickCard).single) !== JSON.stringify(PICK)) wrong.push("a card carrying a pick read " + JSON.stringify(cards.cardOf(pickCard).single));
    } catch (e: any) { wrong.push("a card was refused: " + String(e?.message ?? e).slice(0, 120)); }
  }
  if (wrong.length > 0) return broken(wrong.join("; ").slice(0, 900));
  return held("plan " + base.name + " read single null and gates null without the keys, whole with them, a sleeping gate refused by name" + (card ? "; a card read its pick or null" : "; no card in the document to read"));
});