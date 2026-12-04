// protects: server/modules/cerberus/fix/fix-words.ts, server/modules/cerberus/fix/fix-view.ts, server/modules/cerberus/fix/fix-facts.ts, server/modules/cerberus/fix/fix.routes.ts, server/modules/cerberus/fix/fix-standings.ts, /home/lyphe/.claude/hooks/dispatcher/cmd/bug.py
// writes: none
//
// THE JOINED READ (cerberus--fix-pipeline, phase 11). The house's ticket line and the API's Fixes view read the same
// tickets: every open Cerberus ticket that sits on a card (dispatcher bug list --source cerberus --json) is one problem
// of GET /api/cerberus/fix, matched by ticket id, and a problem the pipeline is not working says why and offers an act
// (Start again or Close the ticket); one on a ticket also says why (its card's outcome and last word), unless its check passes again: that stale ticket's act is Close and its words are its why. The read presses nothing: fix_acts gains no close or requeue row across it (a tick
// may still diagnose or clear on its own; those are not presses). Read only: one dispatcher list, one GET, two
// read-only counts of the live Cerberus store.

import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { api } from "../lib/app.mjs";

const DISPATCHER = path.join(os.homedir(), ".claude", "scripts", "dispatcher");
const STORE = path.join(os.homedir(), ".cloudcli", "cerberus.db");
const PRESSES = "SELECT count(*) FROM fix_acts WHERE act IN ('close', 'requeue')";

const firstLine = (error) => String(error?.message ?? error).split("\n")[0];

function presses() {
  return Number(execFileSync("sqlite3", ["-readonly", STORE, PRESSES], { encoding: "utf8", timeout: 30000 }).trim());
}

function openTicketsOnCards() {
  const listed = JSON.parse(execFileSync(DISPATCHER, ["bug", "list", "--source", "cerberus", "--json"], { encoding: "utf8", timeout: 60000 }));
  const tickets = Array.isArray(listed) ? listed : listed.tickets ?? [];
  if (tickets.length > 0 && !tickets.some((ticket) => "card" in ticket)) throw new Error("the list's tickets carry no card field");
  return tickets.filter((ticket) => ticket.source === "cerberus" && ticket.card && !ticket.ended_at && !ticket.endedAt);
}

runCase(async () => {
  let open;
  let before;
  try {
    open = openTicketsOnCards();
    before = presses();
  } catch (error) {
    return cannotRun("the house's ticket list or the Cerberus store would not read — " + firstLine(error));
  }
  const view = await api("/api/cerberus/fix");
  if (view.status !== 200 || !view.json || !Array.isArray(view.json.problems)) {
    return broken("GET /api/cerberus/fix answered " + view.status + ", not a view with problems — " + String(view.text).slice(0, 200));
  }
  const wrong = [];
  const byTicket = new Map(view.json.problems.filter((p) => p.ticket).map((p) => [p.ticket.id, p]));
  for (const ticket of open) {
    if (!byTicket.has(ticket.id)) wrong.push("open ticket " + ticket.id + " (" + ticket.title + ") is on no problem of the view");
  }
  const notWorked = view.json.problems.filter((p) => p.standing && p.standing.kind === "not_worked");
  for (const p of notWorked) {
    // A ticket's card that is not at work owes its outcome and last word as the why; a trouble with no ticket (no cause
    // found, failed out) says its reason in its words.
    if (!p.standing.words || !p.standing.can || (p.ticket && !p.standing.why && p.standing.can !== "close")) {
      wrong.push(p.node + "/" + p.key + " reads not worked with words " + JSON.stringify(p.standing.words) + ", why " + JSON.stringify(p.standing.why) + ", act " + JSON.stringify(p.standing.can));
    }
  }
  let after;
  try {
    after = presses();
  } catch (error) {
    return cannotRun("the Cerberus store would not read again — " + firstLine(error));
  }
  if (after !== before) wrong.push("fix_acts gained " + (after - before) + " close or requeue row(s) across a read");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held(open.length + " open Cerberus tickets on cards, each a problem of GET /api/cerberus/fix; " + notWorked.length + " not worked, each with its words and an act, and its why unless it is a stale ticket to Close; the read pressed nothing");
});
