// protects: server/modules/kanban-dispatch/kanban-dispatch.cards.ts, server/modules/kanban-dispatch/kanban-dispatch.apply.ts, /home/lyphe/.claude/hooks/dispatcher/cmd/card.py
// writes: none
//
// A BOARD NOTE'S STAMP FITS WHAT THE DISPATCHER READS. A board note is stamped with the board's cards
// (boardAnswer, kanban-dispatch.cards.ts), piped whole by stampNote (kanban-dispatch.apply.ts) to
// "dispatcher card applied <id> --result -", whose _stdin (hooks/dispatcher/cmd/card.py) refuses anything over
// STDIN_MAX characters. A board that outgrew that limit left its note unstamped on every pass and its card held
// (note 31517, 2026-12-07). Here a scratch board of 40 open and 400 Done cards, each with a 2,000-character
// description and 3,000-character closing remarks (about 2 MB whole), is answered through the stand-in dispatcher
// of lib/board_placing.mjs; the stamp it heard is measured against card.py's STDIN_MAX, read from the file, and
// piped into card.py's own _stdin. The answer must still name every open card and the newest Done card.

import { spawnSync } from "node:child_process";
import { closeSync, openSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { gitFolder, mountBoardDispatch, placingRig, quietJournal } from "../lib/board_placing.mjs";

const HOOKS = "/home/lyphe/.claude/hooks";
const CARD_PY = path.join(HOOKS, "dispatcher/cmd/card.py");
const OPEN = 40;
const DONE = 400;

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const limitLine = /^STDIN_MAX\s*=\s*([\d_]+)/m.exec(readFileSync(CARD_PY, "utf8"));
  if (!limitLine) return cannotRun("hooks/dispatcher/cmd/card.py declares no STDIN_MAX = <number>");
  const limit = Number(limitLine[1].replace(/_/g, ""));

  const rig: any = await placingRig(t, "board-stamp-size", {});
  const R = await gitFolder(path.join(rig.folder, "repo"));
  quietJournal(t);
  const { kanban } = await rig.open();
  const { kanbanBoardsService: boards, kanbanCardsService: cards } = kanban as any;
  const board = boards.createBoard({ name: "Big board", repos: [R] });
  const asking = cards.createCard(board.id, { title: "the asking card", status: "active" });
  const openIds: string[] = [];
  for (let i = 0; i < OPEN; i++) openIds.push(cards.createCard(board.id, { title: "open card " + i, status: "todo", description: "o".repeat(2000) }).id);
  for (let i = 0; i < DONE; i++) {
    const c = cards.createCard(board.id, { title: "done card " + i, status: "todo", description: "d".repeat(2000) });
    cards.updateCard(c.id, { closingRemarks: "r".repeat(3000) });
    cards.moveCard(c.id, { status: "done" });
  }
  await new Promise((r) => setTimeout(r, 1100));
  const newest = cards.createCard(board.id, { title: "the newest done card", status: "todo", description: "n".repeat(2000) });
  cards.updateCard(newest.id, { closingRemarks: "the newest fix" });
  cards.moveCard(newest.id, { status: "done" });

  await rig.addNotes([{ id: 1, board: board.id, card: asking.id, title: "the asking card", kind: "board", payload: { board: board.id } }]);
  const mounted: any = await mountBoardDispatch(t);
  if (mounted.unmounted) return broken(mounted.unmounted);
  await rig.settle();

  const calls = await rig.calls();
  const stamp = calls.find((c: any) => c.argv[0] === "card" && c.argv[1] === "applied" && c.argv[2] === "1");
  if (!stamp) return broken("kanban-dispatch.apply.ts never ran card applied for the board note (calls: " + calls.map((c: any) => c.argv.join(" ")).join("; ").slice(0, 200) + ")");
  const text = typeof stamp.stdin === "string" ? stamp.stdin : "";
  const wrong: string[] = [];
  const size = Array.from(text).length;
  // Fed from a file, as a pipe would be: card.py stops reading one character past its limit, so a pipe from here would end in EPIPE.
  const stampFile = path.join(rig.folder, "stamp.json");
  writeFileSync(stampFile, text);
  const fd = openSync(stampFile, "r");
  const fed = spawnSync("python3", ["-I", "-c", "import sys; sys.path.insert(0, " + JSON.stringify(HOOKS) + "); from dispatcher.cmd import card; print(len(card._stdin()))"], { stdio: [fd, "pipe", "pipe"], encoding: "utf8" });
  closeSync(fd);
  if (fed.error || (fed.status !== 0 && !/Refused|stdin is over/.test(fed.stderr))) return cannotRun("card.py's _stdin could not be run: " + String(fed.error ?? fed.stderr).split("\n").filter(Boolean).pop());
  if (size > limit || fed.status !== 0) {
    wrong.push("kanban-dispatch.cards.ts boardAnswer answered " + size + " characters for a " + (OPEN + DONE + 1) + "-card board; kanban-dispatch.apply.ts stampNote piped it whole; hooks/dispatcher/cmd/card.py _stdin (STDIN_MAX " + limit + ") " + (fed.status === 0 ? "read it" : "refused it: " + String(fed.stderr).trim().split("\n").pop()));
  }
  let answer: any = null;
  try { answer = JSON.parse(text); } catch { wrong.push("kanban-dispatch.apply.ts piped a stamp that is not JSON: " + JSON.stringify(text.slice(0, 80))); }
  if (answer) {
    const openSaid = new Set((Array.isArray(answer.open) ? answer.open : []).map((c: any) => c.id));
    const doneSaid = new Set((Array.isArray(answer.done) ? answer.done : []).map((c: any) => c.id));
    const missing = openIds.filter((id) => !openSaid.has(id));
    if (missing.length) wrong.push("kanban-dispatch.cards.ts boardAnswer left out " + missing.length + " of " + OPEN + " open cards");
    if (!doneSaid.has(newest.id)) wrong.push("kanban-dispatch.cards.ts boardAnswer left out the newest Done card");
    if (openSaid.has(asking.id) || doneSaid.has(asking.id)) wrong.push("kanban-dispatch.cards.ts boardAnswer named the asking card itself");
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("the board note's stamp was " + size + " characters (STDIN_MAX " + limit + "), card.py's _stdin read it, and it names all " + OPEN + " open cards and the newest Done card");
});
