// protects: server/modules/arete/arete.module.ts, server/modules/arete/arete-state.service.ts, server/modules/arete/arete-line-fields.ts, server/modules/arete/arete.routes.ts, server/index.ts, server/modules/kanban/kanban-boards.service.ts, server/shared/kanban-types.ts, /home/lyphe/.claude/hooks/dispatcher/cmd/housekeeping.py
// writes: none
// The second mount of Arete's one relay (housekeeping-tab, phase 5, seams H and I): GET /api/housekeeping is dispatcher
// housekeeping show --json's document (generated_at aside, read again three times at most before a difference is a break) with
// the line's board added, and that board is Housekeeping's own, not Optimizations'. Signed out, the read is refused. Nothing is
// written: the board is made on first use by the server itself, as the route does on any read.
import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { api, apiWithNoToken } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const BIN = path.join(os.homedir(), ".claude", "scripts", "dispatcher");
const KEYS = ["generated_at", "settings", "run", "ground", "expense", "removed", "tickets", "suggestions", "board"];

function verb(args) {
  return new Promise((resolve) => {
    execFile(BIN, args, { cwd: os.homedir(), timeout: 60000, maxBuffer: 64 * 1024 * 1024 }, (error, stdout) => resolve({ error: error, out: String(stdout || "") }));
  });
}
function picture(d) {
  const s = d.settings || {};
  const run = d.run || {};
  return JSON.stringify({
    keys: Object.keys(d).filter((k) => k !== "board").sort(),
    schedule: s.schedule, minutes: s.minutes, tickets: s.tickets, judges: s.judges,
    include: s.include, exclude: s.exclude,
    projects: (s.projects || []).map((p) => p.name),
    out: run.out ? run.out.id : null, last: run.last ? run.last.id : null,
    ground: (d.ground || []).map((g) => g.project + "=" + g.covered + "/" + g.total + "/" + g.flagged),
    removed: (d.removed || []).map((r) => r.id + (r.restored_at ? "r" : "")),
    items: ((d.tickets || {}).items || []).map((i) => (i.id ?? i.ticket) + ":" + i.lines + "/" + i.struck),
  });
}

runCase(async () => {
  // The one call whose 401 is the promise, so the door hands it back instead of ending the case.
  const out = await apiWithNoToken("/api/housekeeping", { judge401: false });
  if (out.status !== 401 && out.status !== 403) return broken("GET /api/housekeeping signed out answered " + out.status + ", not a refusal");
  let last = "";
  let agreed = null;
  let route = null;
  for (let turn = 0; turn < 3 && !agreed; turn += 1) {
    const r = await api("/api/housekeeping");
    if (r.status !== 200 || !r.json || !r.json.settings) return broken("GET /api/housekeeping answered " + r.status + ": " + String(r.text || "").slice(0, 200));
    const v = await verb(["housekeeping", "show", "--json"]);
    if (v.error) return cannotRun("dispatcher housekeeping show --json did not answer: " + String(v.error.message).split("\n")[0]);
    let doc;
    try { doc = JSON.parse(v.out); } catch (e) { return cannotRun("dispatcher housekeeping show --json printed no JSON"); }
    route = r.json;
    if (picture(r.json) === picture(doc)) agreed = picture(doc);
    else last = "route " + picture(r.json).slice(0, 300) + " | verb " + picture(doc).slice(0, 300);
  }
  if (!agreed) return broken("three reads in a row, GET /api/housekeeping and dispatcher housekeeping show --json disagree: " + last);
  const missing = KEYS.filter((k) => !(k in route));
  if (missing.length > 0) return broken("GET /api/housekeeping carries no " + missing.join(", "));
  if (!Array.isArray(route.settings.exclude)) return broken("the picture's settings carry no exclude list");
  const board = route.board || {};
  if (board.name !== "Housekeeping" || board.autonomy !== true || !board.id) return broken("the picture's board is " + JSON.stringify(board) + ", not a running board named Housekeeping");
  const arete = await api("/api/arete");
  if (arete.status !== 200 || !arete.json || !arete.json.board) return broken("GET /api/arete answered " + arete.status + " beside the second mount: " + String(arete.text || "").slice(0, 160));
  if (arete.json.board.name !== "Optimizations") return broken("GET /api/arete's board is " + JSON.stringify(arete.json.board) + ", not Optimizations");
  if (arete.json.board.id === board.id) return broken("both mounts name board " + board.id + ": Housekeeping has no board of its own");
  return held("GET /api/housekeeping is dispatcher housekeeping show --json (" + agreed.slice(0, 160) + ") plus board " + board.id + " Housekeeping; /api/arete keeps " + arete.json.board.id + " Optimizations; signed out " + out.status);
});
