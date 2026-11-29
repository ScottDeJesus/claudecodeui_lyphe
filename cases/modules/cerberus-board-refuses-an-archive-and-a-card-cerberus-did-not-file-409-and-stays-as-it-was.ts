// Cerberus's board is the detector's own: archiving it is refused 409 KANBAN_BOARD_IS_DETECTORS (switch it off
// instead) and leaves it live and running; a card not made by cerberus (a chat's, or one with no actor, as a person's
// press through the UI) is refused 409 KANBAN_BOARD_TAKES_TICKETS; cerberus's own card is made; a person's board is unchanged.
//
// protects: server/modules/kanban/kanban-boards.service.ts, server/modules/kanban/kanban-cards.service.ts, server/modules/kanban/kanban-cards.guards.ts
// writes: none

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { placingRig, quietJournal } from "../lib/board_placing.mjs";

const ARCHIVE_WORDS = "Cerberus's board cannot be archived. Switch it off instead.";
const TICKET_WORDS = "Cerberus's board takes only what Cerberus files.";
const IS = (e: any) => String(e?.code ?? "?") + "/" + String(e?.statusCode ?? e?.status ?? "?");
const CARD = { title: "a card", description: "words", priority: "medium", status: "todo" };

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const rig = await placingRig(t, "detector-refusals", {});
  quietJournal(t);
  const { kanban } = await rig.open();
  const boards: any = (kanban as any).kanbanBoardsService;
  const cards: any = (kanban as any).kanbanCardsService;
  const roster: any = (kanban as any).kanbanRosterService;
  if (!boards || !cards) return cannotRun("the kanban barrel exports no boards or cards service");
  if (typeof boards.detectorBoard !== "function") return broken("kanbanBoardsService has no detectorBoard: Cerberus has no board of its own to guard");
  const board = boards.detectorBoard("cerberus");
  const wrong: string[] = [];

  try {
    boards.updateBoard(board.id, { archived: true });
    wrong.push("archiving Cerberus's board went through");
  } catch (e: any) {
    if (e?.code !== "KANBAN_BOARD_IS_DETECTORS" || e?.statusCode !== 409) wrong.push("the archive was refused " + IS(e) + ", not KANBAN_BOARD_IS_DETECTORS/409");
    if (e?.message !== ARCHIVE_WORDS) wrong.push("the archive's refusal says " + JSON.stringify(e?.message));
  }
  const after = boards.getBoard(board.id);
  if (after?.archived !== false || after?.autonomy !== true) wrong.push("after the refused archive the board reads archived " + after?.archived + ", autonomy " + after?.autonomy);

  const foreign: [string, any][] = [["a chat", { actor: "chat" }], ["no one", undefined]];
  for (const [who, context] of foreign) {
    try {
      cards.createCard(board.id, { ...CARD, title: "made by " + who }, context);
      wrong.push("a card made by " + who + " landed on Cerberus's board");
    } catch (e: any) {
      if (e?.code !== "KANBAN_BOARD_TAKES_TICKETS" || e?.statusCode !== 409) wrong.push("a card made by " + who + " was refused " + IS(e) + ", not KANBAN_BOARD_TAKES_TICKETS/409");
      else if (e?.message !== TICKET_WORDS) wrong.push("the card refusal says " + JSON.stringify(e?.message));
    }
  }
  try {
    const own = cards.createCard(board.id, { ...CARD, title: "made by cerberus" }, { actor: "cerberus" });
    if (cards.createdBy(own.id) !== "cerberus") wrong.push("cerberus's card reads created by " + cards.createdBy(own.id));
  } catch (e: any) {
    wrong.push("cerberus's own card was refused " + IS(e) + ": " + String(e?.message ?? e));
  }
  const held_ = roster ? roster.boardCards(board.id).map((c: any) => c.title) : [];
  if (roster && JSON.stringify(held_) !== JSON.stringify(["made by cerberus"])) wrong.push("Cerberus's board holds " + JSON.stringify(held_));

  const plain = boards.createBoard({ name: "A person's board", repos: [] });
  try {
    cards.createCard(plain.id, { ...CARD, title: "a chat's card" }, { actor: "chat" });
  } catch (e: any) {
    wrong.push("a person's board refused a chat's card " + IS(e));
  }

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("archive refused 409 KANBAN_BOARD_IS_DETECTORS in its words, board still live and running; a chat's and an actorless card refused 409 KANBAN_BOARD_TAKES_TICKETS; cerberus's card made; a person's board took a chat's card");
});
