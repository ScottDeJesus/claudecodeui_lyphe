// protects: server/modules/schedules/schedules-reconcile.ts, server/modules/schedules/schedules-sync.service.ts
// writes: none
//
// The Schedules sync must not erase a run it already knew (card: weekly rnd scout shows never-run). reconcile() is handed the
// stored rows and the journal read; journald's retention is far shorter than the week the sync asks for, so a weekly job's run
// is often absent from the read. Absent, or older than the stored instant: the stored lastRunAt and lastResult stand. A newer
// journal instant still replaces it, and a line the registry never tracked, with no journal entry, still reads null.
// reconcile() is a pure function: imported by absolute path and called with rows the case builds. Nothing is read or written.

import { runCase, held, broken } from "../lib/case.mjs";

const RECONCILE = "/home/lyphe/.claude/claudecodeui_lyphe/server/modules/schedules/schedules-reconcile.ts";
const PLACE = "schedules-reconcile.ts reconcile()";
const KNOWN = "2026-12-07T06:30:00.000Z";
const OLDER = "2026-12-01T06:30:00.000Z";
const NEWER = "2026-12-14T06:30:00.000Z";
const NOW = "2026-12-14T09:08:58.000Z";

await runCase(async () => {
  const { reconcile } = await import(RECONCILE);
  const line = {
    origin: "user",
    owner: "lyphe",
    expression: "30 6 * * 1",
    command: "/home/lyphe/.claude/scripts/dispatcher rnd scout >> /tmp/case-rnd-scout.log 2>&1",
    source: "crontab -l (lyphe)",
    logPath: "/tmp/case-rnd-scout.log",
    note: null,
  };
  const first = reconcile([], [line], new Map(), "2026-11-27T00:00:00.000Z").upserts[0];
  if (!first) return broken(PLACE + " gained no row for a new line");
  const wrong = [];
  if (first.lastRunAt !== null || first.lastResult !== null)
    wrong.push(PLACE + " gives an untracked line with no journal entry lastRunAt " + JSON.stringify(first.lastRunAt) + " / lastResult " + JSON.stringify(first.lastResult) + ", not null");
  const stored = { ...first, drift: "none", lastRunAt: KNOWN, lastResult: "invoked" };

  const run = (journal) => reconcile([stored], [line], journal, NOW).upserts.find((r) => r.id === stored.id);
  const rotated = run(new Map());
  if (!rotated) return broken(PLACE + " wrote no row for the tracked line");
  if (rotated.lastRunAt !== KNOWN || rotated.lastResult !== "invoked")
    wrong.push(PLACE + " with the run rotated out of the journal writes lastRunAt " + JSON.stringify(rotated.lastRunAt) + " / lastResult " + JSON.stringify(rotated.lastResult) + ", not the stored " + KNOWN + " / invoked");
  const older = run(new Map([[line.command, OLDER]]));
  if (older.lastRunAt !== KNOWN || older.lastResult !== "invoked")
    wrong.push(PLACE + " with an older journal hit rolls lastRunAt back to " + JSON.stringify(older.lastRunAt) + " / " + JSON.stringify(older.lastResult));
  const newer = run(new Map([[line.command, NEWER]]));
  if (newer.lastRunAt !== NEWER || newer.lastResult !== "invoked")
    wrong.push(PLACE + " with a newer journal hit writes " + JSON.stringify(newer.lastRunAt) + " / " + JSON.stringify(newer.lastResult) + ", not " + NEWER + " / invoked");
  if (wrong.length) return broken(wrong.join("; "));
  return held("a rotated-out or older journal read keeps the stored " + KNOWN + " / invoked, a newer one replaces it, an untracked line with none reads null");
});