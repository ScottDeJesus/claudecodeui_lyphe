// protects: server/modules/kanban/index.ts, server/modules/kanban/kanban-roster.service.ts, server/modules/database/index.ts
// writes: none
//
// Card "kanban: the KanbanRosterCard re-export and the KanbanRosterService type are named by nothing": the barrel
// server/modules/kanban/index.ts ended with `export type { KanbanRosterCard } from '@/modules/database/index.js'`, which
// no importer of the barrel takes, and kanban-roster.service.ts declared `export type KanbanRosterService = typeof
// kanbanRosterService`, which nothing names. The card removes both lines. This case holds that they stay gone and that
// what they sat beside stays: the barrel exports no KanbanRosterCard and still exports kanbanRosterService; the service
// declares no KanbanRosterService and still imports its KanbanRosterCard type; no tracked file outside cases/ names
// KanbanRosterService; no tracked file under server/ or src/ outside server/modules/database names KanbanRosterCard but
// the service; the database barrel still exports KanbanRosterCard; and a signed-in page at 1440x900 and 390x844 that
// fetches /api/kanban/boards from the dev client gets 200 with a boards list (the board module still mounts).
// A BROKEN line names each thing found wrong. Nothing is written.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const BARREL = "server/modules/kanban/index.ts";
const SERVICE = "server/modules/kanban/kanban-roster.service.ts";
const DB_BARREL = "server/modules/database/index.ts";
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

function gitGrep(args) {
  try {
    return execFileSync("git", ["grep", "-n", ...args], { cwd: REPO, encoding: "utf8" }).split("\n").filter(Boolean);
  } catch (error) {
    if (error.status === 1) return []; // git grep: no match
    throw error;
  }
}

const text = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8");

runCase(async (t) => {
  const wrong = [];
  const said = [];
  const barrel = text(BARREL);
  if (/\bKanbanRosterCard\b/.test(barrel)) wrong.push(`${BARREL} still names KanbanRosterCard`);
  if (!/export\s*\{\s*kanbanRosterService\s*\}/.test(barrel)) wrong.push(`${BARREL} no longer exports kanbanRosterService`);
  const service = text(SERVICE);
  if (/\bKanbanRosterService\b/.test(service)) wrong.push(`${SERVICE} still declares KanbanRosterService`);
  if (!/type KanbanRosterCard\b[^\n]*from '@\/modules\/database\/index\.js'/.test(service)) wrong.push(`${SERVICE} lost its KanbanRosterCard type import`);
  if (!/export const kanbanRosterService\b/.test(service)) wrong.push(`${SERVICE} no longer exports kanbanRosterService`);
  if (!/\bKanbanRosterCard\b/.test(text(DB_BARREL))) wrong.push(`${DB_BARREL} no longer exports KanbanRosterCard`);
  const aliasNamers = gitGrep(["-w", "KanbanRosterService", "--", ".", ":!cases/"]);
  if (aliasNamers.length) wrong.push(`KanbanRosterService still named at ${aliasNamers.join(", ")}`);
  const cardNamers = gitGrep(["-w", "KanbanRosterCard", "--", "server", "src", ":!server/modules/database/"])
    .filter((l) => !l.startsWith(SERVICE + ":"));
  if (cardNamers.length) wrong.push(`KanbanRosterCard named outside the database and the service at ${cardNamers.join(", ")}`);
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const got = await page.evaluate(async () => {
      const token = window.localStorage.getItem("auth-token");
      const r = await fetch("/api/kanban/boards", { cache: "no-store", headers: { Authorization: "Bearer " + token } });
      let boards = null;
      try { const j = await r.json(); boards = Array.isArray(j.boards) ? j.boards.length : null; } catch { boards = null; }
      return { status: r.status, boards };
    });
    if (got.status !== 200 || got.boards === null) wrong.push(`at ${size.name} /api/kanban/boards answered ${got.status} with no boards list`);
    else said.push(`${size.name}: /api/kanban/boards 200 with ${got.boards} boards`);
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held(`no KanbanRosterCard re-export in the kanban barrel, no KanbanRosterService anywhere, the service and database exports stand, and ${said.join("; ")}`);
});
