// protects: server/modules/cerberus/fix/fix-view.ts, server/modules/cerberus/fix/fix.routes.ts, server/modules/cerberus/fix/fix-plan.ts, server/modules/cerberus/fix/fix-words.ts, server/modules/cerberus/fix/fix-facts.ts
// writes: none
//
// THE FIXES PAGE READS WHERE EACH PROBLEM STANDS (cerberus--fix-pipeline, interface I). GET /api/cerberus/fix answers
// CerberusFixView. A card's state comes from the dispatcher's status document, never copied into the store: a card at
// work (queued, walking, asking) reads queued, fixing or asking; an open ticket's card in any other state reads not
// worked, with the card's own outcome and last word as why, and can be started again; one sitting on another board says
// it was filed before Cerberus had a board. Read only: one GET and two dispatcher status reads; nothing written.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { api } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const KINDS = new Set(["watching", "diagnosing", "queued", "fixing", "asking", "offered", "suggested", "not_worked", "fixed"]);
const CAN = new Set(["restart", "close", null]);
const AT_WORK = { told: "queued", queued: "queued", walking: "fixing", asking: "asking" };

function dispatcherCards() {
  const door = [path.join(os.homedir(), ".claude/scripts/dispatcher"), "dispatcher"].find((p) => p === "dispatcher" || fs.existsSync(p));
  const doc = JSON.parse(execFileSync(door, ["status", "--json"], { encoding: "utf8", timeout: 60_000, maxBuffer: 512 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] }));
  return new Map((doc.cards ?? []).map((c) => [c.board + "/" + c.card, c.state]));
}

runCase(async () => {
  let before;
  try { before = dispatcherCards(); } catch (error) { return cannotRun("dispatcher status --json would not answer: " + String(error?.message ?? error).split("\n")[0]); }
  let r;
  try { r = await api("/api/cerberus/fix"); } catch (error) { return cannotRun("the API would not answer: " + String(error?.message ?? error).split("\n")[0]); }
  let after;
  try { after = dispatcherCards(); } catch (error) { return cannotRun("the second dispatcher status --json would not answer: " + String(error?.message ?? error).split("\n")[0]); }
  if (r.status === 404) return broken("GET /api/cerberus/fix is not mounted (404)");
  if (r.status >= 500) return broken("GET /api/cerberus/fix answered " + r.status + ": " + JSON.stringify(r.json).slice(0, 200));
  if (r.status !== 200) return cannotRun("GET /api/cerberus/fix answered " + r.status);
  const v = r.json;
  const wrong = [];
  if (typeof v?.board?.id !== "string" || typeof v?.board?.name !== "string" || typeof v?.board?.autonomy !== "boolean") wrong.push("board is " + JSON.stringify(v?.board));
  if (!Number.isInteger(v?.fixers) || v.fixers < 1 || v.fixers > 4) wrong.push("fixers is " + JSON.stringify(v?.fixers));
  if (!Array.isArray(v?.problems) || !Array.isArray(v?.fixedLately)) return broken("problems or fixedLately is not a list: " + JSON.stringify(v).slice(0, 200));
  let judged = 0;
  let stranded = 0;
  for (const p of [...v.problems, ...v.fixedLately]) {
    const at = (p?.node ?? "?") + "/" + (p?.key ?? "?");
    const s = p?.standing;
    if (!KINDS.has(s?.kind) || typeof s?.words !== "string" || s.words.trim() === "" || !(s.why === null || typeof s.why === "string") || !CAN.has(s.can)) { wrong.push(at + ": standing " + JSON.stringify(s)); continue; }
    if (p.ticket === null || p.ticket === undefined) continue;
    const t = p.ticket;
    if (!Number.isInteger(t.id) || typeof t.boardId !== "string" || typeof t.cardId !== "string") { wrong.push(at + ": ticket " + JSON.stringify(t)); continue; }
    const id = t.boardId + "/" + t.cardId;
    const state = before.get(id);
    if (state === undefined || state !== after.get(id)) continue;
    judged += 1;
    const want = AT_WORK[state] ?? "not_worked";
    if (s.kind !== want) { wrong.push(at + " (ticket " + t.id + "): its card is " + state + " and it reads " + s.kind + ", wanted " + want); continue; }
    if (want !== "not_worked") continue;
    stranded += 1;
    if (s.can !== "restart" || typeof s.why !== "string" || s.why.trim() === "") wrong.push(at + " (ticket " + t.id + "): not worked with why " + JSON.stringify(s.why) + " and can " + s.can + ", wanted a why and restart");
    else if (t.boardId !== v.board.id && !s.why.includes("filed before Cerberus had a board")) wrong.push(at + " (ticket " + t.id + "): sits on " + t.boardName + " and its why does not say it was filed before Cerberus had a board: " + JSON.stringify(s.why));
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held(v.problems.length + " problems on " + v.board.name + " (" + v.fixers + " at once); " + judged + " tickets judged against their cards, " + stranded + " not worked each with its why and Start again");
});
