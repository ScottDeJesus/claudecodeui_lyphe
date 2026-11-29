// protects: server/modules/kanban/routes/board.routes.ts, server/modules/kanban/kanban-boards.service.ts
// writes: none
//
// The board the house's own tickets land on: a board named House, made once through POST /api/kanban/boards over the
// house's folders (/home/lyphe/.claude and this repo), is kept. The proof board made beside it to walk one ticket end to
// end (Ways in proof, the same two folders) must never be chosen over House for a ticket filed in those folders.
// boardForPath (kanban-boards.service.ts) ranks the boards whose folders hold a ticket's path by the longest folder that
// holds it, then by the switch (on first), then by the oldest board, then by id. This case ranks House and every Ways in
// proof board that is not archived the same way, for a ticket filed in each house folder, and a proof board is wrong
// only when it would rank first. House's own switch is the operator's and is not checked: on, it only makes House win.
//
// Reads only: the running server's board list with the checks token.

import { api } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const ROUTE = "/api/kanban/boards?includeArchived=1";
const HOUSE_FOLDERS = ["/home/lyphe/.claude", "/home/lyphe/.claude/claudecodeui_lyphe"];
const NO_MATCH = -1;

/** The length of the longest folder of the board that holds `folder`, or NO_MATCH, as boardForPath's longestContainingRepo. */
function matchedLength(board, folder) {
  let best = NO_MATCH;
  for (const repo of board.repos ?? []) {
    const root = repo.replace(/\/+$/, "");
    if ((folder === root || folder.startsWith(`${root}/`)) && root.length > best) best = root.length;
  }
  return best;
}

/** boardForPath's order for one folder: negative when `left` is chosen before `right`. */
function rank(left, right, folder) {
  const ascending = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return (
    matchedLength(right, folder) - matchedLength(left, folder) ||
    Number(right.autonomy) - Number(left.autonomy) ||
    ascending(left.createdAt, right.createdAt) ||
    ascending(left.id, right.id)
  );
}

runCase(async () => {
  const out = await api(ROUTE);
  if (out.status !== 200) return broken(`GET ${ROUTE} answered ${out.status}`);
  const boards = Array.isArray(out.json) ? out.json : (out.json?.boards ?? []);
  const wrong = [];

  const houses = boards.filter((b) => b.name === "House" && !b.archived);
  if (houses.length !== 1) return broken(`${houses.length} boards named House stand, not one`);
  const [house] = houses;
  const folders = [...(house.repos ?? [])].sort();
  if (JSON.stringify(folders) !== JSON.stringify([...HOUSE_FOLDERS].sort())) {
    wrong.push(`House names the folders ${JSON.stringify(house.repos)}, not ${JSON.stringify(HOUSE_FOLDERS)}`);
  }
  if (typeof house.createdAt !== "string") return broken("the board list answers no createdAt, so boardForPath's tie-break cannot be ranked");

  const proofs = boards.filter((b) => b.name === "Ways in proof" && !b.archived && b.detector == null);
  for (const proof of proofs) {
    const outbids = HOUSE_FOLDERS.filter((folder) => matchedLength(proof, folder) !== NO_MATCH && rank(proof, house, folder) < 0);
    if (outbids.length) wrong.push(`Ways in proof (${proof.id}) would be chosen over House for a ticket filed in ${outbids.join(", ")}`);
  }

  if (wrong.length) return broken(wrong.join("; "));
  return held("one House board stands over the two house folders, and no Ways in proof board would be chosen over it for a ticket filed there");
});
