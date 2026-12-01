// protects: server/shared/kanban-types.ts, server/modules/kanban/kanban-boards.service.ts, server/modules/kanban-dispatch/kanban-dispatch.tickets.ts
// writes: none
// The Housekeeping board (housekeeping-tab, phase 5, seam H): the placing pass sends a ticket by its source, so one whose source is
// housekeeping goes to Housekeeping's own board (kanbanBoardsService.detectorBoard, named Housekeeping, running itself), stamped
// with repos [its folder], though a person's board names that folder; an arete ticket of the same folder goes to Optimizations,
// another board; a chat ticket goes by boardForPath as before. The dispatcher is lib/board_placing.mjs's stand-in; the boards
// live in a database this case makes. Both detector tickets ride the Backlog lane (not_ready), as a low ticket of hers is filed.

import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { gitFolder, mountBoardDispatch, placingRig, quietJournal } from "../lib/board_placing.mjs";

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const rig = await placingRig(t, "housekeeping-placing", {});
  const R = await gitFolder(path.join(rig.folder, "repo-r"));
  const inR = path.join(R, "sub");
  const seeded = await rig.state();
  seeded.tickets = [
    { id: 1, source: "housekeeping", path: inR, title: "Remove 3 stray files in sub", description: "1. a.bak - rg found no use", priority: "low", shots: [], tags: ["housekeeping"], lane: "not_ready", state: "filed" },
    { id: 2, source: "chat", path: inR, title: "a chat's ticket", description: "the words", priority: "medium", shots: [], tags: [], lane: "todo", state: "filed" },
    { id: 3, source: "arete", path: inR, title: "an optimization", description: "the words", priority: "low", shots: [], tags: ["optimization"], lane: "not_ready", state: "filed" },
  ];
  const { writeFile } = await import("node:fs/promises");
  await writeFile(path.join(rig.folder, "state.json"), JSON.stringify(seeded));

  quietJournal(t);
  const { kanban } = await rig.open();
  const { kanbanBoardsService: boards, kanbanCardsService: cards } = kanban as any;
  const folderBoard = boards.createBoard({ name: "Folder board", repos: [R] });
  if (!folderBoard?.id) return cannotRun("the scratch folder board would not be made");

  const mounted: any = await mountBoardDispatch(t);
  if (mounted.unmounted) return broken(mounted.unmounted);
  await rig.settle();
  mounted.poke();
  await rig.settle();

  const wrong: string[] = [];
  const heard: any[] = await rig.calls();
  const stampOf = (id: number) => {
    const tries = heard.filter((c) => c.argv[0] === "bug" && c.argv[1] === "placed" && c.argv[2] === String(id));
    if (tries.length === 0) return null;
    try {
      return JSON.parse(tries[tries.length - 1].stdin ?? "");
    } catch {
      return { unreadable: tries[tries.length - 1].stdin };
    }
  };
  const listed: any = boards.listBoards(true); const all: any[] = Array.isArray(listed) ? listed : (listed?.boards ?? []);
  const hk = all.filter((b: any) => b.name === "Housekeeping" || b.detector === "housekeeping");
  if (hk.length !== 1) return broken(hk.length + " boards named Housekeeping after the pass, not one: the housekeeping ticket went " + JSON.stringify(stampOf(1)?.board ?? stampOf(1)));
  const hb = hk[0];
  const ob = all.find((b: any) => b.detector === "arete");

  const stamp = stampOf(1);
  if (stamp === null) wrong.push("the housekeeping ticket was never stamped");
  else {
    const want = JSON.stringify({ id: hb.id, name: "Housekeeping", repos: [inR], autonomy: true });
    if (JSON.stringify(stamp.board) !== want) wrong.push("the housekeeping ticket's stamp names board " + JSON.stringify(stamp.board ?? stamp) + ", not " + want);
    const card = stamp.card?.id ? cards.getCard(stamp.card.id) : null;
    if (!card) wrong.push("the housekeeping ticket's stamp carries no card");
    else if (card.boardId !== hb.id) wrong.push("the housekeeping ticket's card sits on " + card.boardId + ", not Housekeeping's board " + hb.id);
  }
  const opt = stampOf(3);
  if (opt === null) wrong.push("the arete ticket was never stamped");
  else if (!ob || opt.board?.id !== ob.id || opt.board?.name !== "Optimizations") wrong.push("the arete ticket was stamped " + JSON.stringify(opt.board ?? opt) + ", not the Optimizations board");
  else if (ob.id === hb.id) wrong.push("Optimizations and Housekeeping are one board " + hb.id);
  const chat = stampOf(2);
  const live = boards.getBoard(folderBoard.id);
  const wantChat = JSON.stringify({ id: live.id, name: live.name, repos: live.repos, autonomy: live.autonomy });
  if (chat === null) wrong.push("the chat's ticket was never stamped");
  else if (JSON.stringify(chat.board) !== wantChat) wrong.push("the chat's ticket was stamped " + JSON.stringify(chat.board ?? chat) + ", not the folder's board " + wantChat);

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the housekeeping ticket became a card on the one board Housekeeping (" + hb.id + ") stamped repos [its folder]; the arete ticket of that folder went to Optimizations (" + ob.id + "); the chat's ticket to the folder's board");
});
