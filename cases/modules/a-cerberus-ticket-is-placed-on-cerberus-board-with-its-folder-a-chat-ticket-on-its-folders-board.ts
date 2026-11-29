// The placing pass sends a ticket by its source: one whose source is cerberus goes to Cerberus's own board
// (kanbanBoardsService.detectorBoard), whatever folder it names and whether or not a board names that folder, and its
// stamp's board names that ticket's folder as its repos ([ticket.path]); every other ticket goes by boardForPath as
// before. The dispatcher is lib/board_placing.mjs's stand-in; the boards live in a database this case makes.
//
// protects: server/modules/kanban-dispatch/kanban-dispatch.tickets.ts, server/modules/kanban/kanban-boards.service.ts
// writes: none

import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { gitFolder, mountBoardDispatch, placingRig, quietJournal } from "../lib/board_placing.mjs";

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const rig = await placingRig(t, "detector-placing", {});
  const R = await gitFolder(path.join(rig.folder, "repo-r"));
  const elsewhere = await gitFolder(path.join(rig.folder, "no-board-here"));
  const inR = path.join(R, "sub");
  const seeded = await rig.state();
  seeded.tickets = [
    { id: 1, source: "cerberus", path: inR, title: "disk on n1 is red", description: "red for an hour", priority: "high", shots: [], tags: [], lane: "todo", state: "filed" },
    { id: 2, source: "chat", path: inR, title: "a chat's ticket", description: "the words", priority: "medium", shots: [], tags: [], lane: "todo", state: "filed" },
    { id: 3, source: "cerberus", path: elsewhere, title: "mem on n2 is red", description: "red for an hour", priority: "high", shots: [], tags: [], lane: "todo", state: "filed" },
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
  const detectors = all.filter((b: any) => b.name === "Cerberus" || b.detector === "cerberus");
  if (detectors.length !== 1) return broken(detectors.length + " boards named Cerberus after the pass, not one: the cerberus tickets went " + JSON.stringify([stampOf(1)?.board?.name ?? stampOf(1), stampOf(3)?.board?.name ?? stampOf(3)]));
  const cb = detectors[0];

  for (const [id, folder] of [[1, inR], [3, elsewhere]] as [number, string][]) {
    const stamp = stampOf(id);
    if (stamp === null) { wrong.push("cerberus ticket " + id + " was never stamped"); continue; }
    const want = JSON.stringify({ id: cb.id, name: "Cerberus", repos: [folder], autonomy: true });
    if (JSON.stringify(stamp.board) !== want) wrong.push("cerberus ticket " + id + "'s stamp names board " + JSON.stringify(stamp.board ?? stamp) + ", not " + want);
    const card = stamp.card?.id ? cards.getCard(stamp.card.id) : null;
    if (!card) wrong.push("cerberus ticket " + id + "'s stamp carries no card");
    else {
      if (card.boardId !== cb.id) wrong.push("cerberus ticket " + id + "'s card sits on " + card.boardId + ", not Cerberus's board");
      if (cards.createdBy(card.id) !== "cerberus") wrong.push("cerberus ticket " + id + "'s card was made by " + cards.createdBy(card.id));
    }
  }
  const chat = stampOf(2);
  const live = boards.getBoard(folderBoard.id);
  const wantChat = JSON.stringify({ id: live.id, name: live.name, repos: live.repos, autonomy: live.autonomy });
  if (chat === null) wrong.push("the chat's ticket was never stamped");
  else if (JSON.stringify(chat.board) !== wantChat) wrong.push("the chat's ticket was stamped " + JSON.stringify(chat.board ?? chat) + ", not the folder's board " + wantChat);
  else if (cards.getCard(chat.card.id).boardId !== folderBoard.id) wrong.push("the chat's card is not on the folder's board");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("both cerberus tickets became cerberus's cards on the one board Cerberus, each stamped with repos [its own folder] (one folder no board names); the chat's ticket of the same folder went to the folder's board");
});
