// The board Cerberus's tickets land on: kanbanBoardsService.detectorBoard('cerberus') answers the live board whose
// kanban_boards.detector is cerberus, made the first time it is asked (name Cerberus, autonomy on, no folder, no project)
// and the same board every later time. It runs itself with no folder, while a person's board still needs one
// (KANBAN_BOARD_NEEDS_REPOS); boardForPath never answers it, even when it names the folder asked about.
//
// protects: server/modules/kanban/kanban-boards.service.ts, server/shared/kanban-types.ts, server/modules/database/repositories/kanban-boards.db.ts, server/modules/database/migrations-kanban-detector.ts, server/modules/database/migrations.ts, server/modules/database/kanban-schema.ts
// writes: none

import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { gitFolder, placingRig, quietJournal } from "../lib/board_placing.mjs";

const IS = (e: any) => String(e?.code ?? "?") + "/" + String(e?.statusCode ?? e?.status ?? "?");

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const rig = await placingRig(t, "detector-board", {});
  const R = await gitFolder(path.join(rig.folder, "repo-r"));
  quietJournal(t);
  const { kanban } = await rig.open();
  const boards: any = (kanban as any).kanbanBoardsService;
  if (!boards) return cannotRun("the kanban barrel exports no kanbanBoardsService");
  if (typeof boards.detectorBoard !== "function") return broken("kanbanBoardsService has no detectorBoard: no board is kept for Cerberus's tickets");

  const wrong: string[] = [];
  let first: any;
  let second: any;
  try {
    first = boards.detectorBoard("cerberus");
    second = boards.detectorBoard("cerberus");
  } catch (e: any) {
    return broken("detectorBoard('cerberus') threw " + IS(e) + ": " + String(e?.message ?? e));
  }
  if (!first?.id || first.id !== second?.id) wrong.push("detectorBoard answered " + first?.id + " then " + second?.id + ", not one board");
  const listed: any = boards.listBoards(true); const all: any[] = Array.isArray(listed) ? listed : (listed?.boards ?? []);
  const carrying = all.filter((b: any) => b.detector === "cerberus");
  if (carrying.length !== 1) wrong.push(carrying.length + " boards carry detector cerberus, not one");
  const shape = JSON.stringify({ name: first?.name, autonomy: first?.autonomy, repos: first?.repos, projectId: first?.projectId, detector: first?.detector, archived: first?.archived });
  const want = JSON.stringify({ name: "Cerberus", autonomy: true, repos: [], projectId: null, detector: "cerberus", archived: false });
  if (shape !== want) wrong.push("the board reads " + shape + ", not " + want);

  try {
    boards.updateBoard(first.id, { autonomy: false });
    const on = boards.updateBoard(first.id, { autonomy: true });
    if (on?.autonomy !== true) wrong.push("switched on again with no folder, it reads autonomy " + on?.autonomy);
  } catch (e: any) {
    wrong.push("switching Cerberus's board off and on with no folder was refused " + IS(e) + ": " + String(e?.message ?? e));
  }
  const plain = boards.createBoard({ name: "A person's board", repos: [] });
  try {
    boards.updateBoard(plain.id, { autonomy: true });
    wrong.push("a person's board naming no folder was switched on: the folder rule was dropped for every board");
  } catch (e: any) {
    if (e?.code !== "KANBAN_BOARD_NEEDS_REPOS") wrong.push("a person's board naming no folder was refused " + IS(e) + ", not KANBAN_BOARD_NEEDS_REPOS");
  }

  let named = "";
  try {
    boards.updateBoard(first.id, { repos: [R] });
    named = " (asked while it named the folder)";
  } catch (e: any) {
    named = " (it could not name the folder: " + IS(e) + ")";
  }
  const alone = boards.boardForPath(R);
  if (alone !== null) wrong.push("boardForPath answered " + alone?.name + " for a folder only Cerberus's board names" + named);
  const folderBoard = boards.createBoard({ name: "Folder board", repos: [R] });
  const beside = boards.boardForPath(path.join(R, "sub"));
  if (beside?.id !== folderBoard.id) wrong.push("boardForPath of a folder under R answered " + beside?.name + ", not the person's board naming R");
  const third = boards.detectorBoard("cerberus");
  if (third?.id !== first.id) wrong.push("asked again after other boards were made, detectorBoard answered another board");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("one board Cerberus, running, no folder, no project, the same id on every ask; it switches on with no folder while a person's board still needs one; boardForPath never answered it" + named);
});
