// protects: /home/lyphe/.claude/hooks/dispatcher/bug_end.py, /home/lyphe/.claude/hooks/dispatcher/cmd/bug_stamps.py, /home/lyphe/.claude/hooks/dispatcher/cmd/bug.py, /home/lyphe/.claude/hooks/dispatcher/store_tickets.py, /home/lyphe/.claude/scripts/bug
// writes: none
//
// THE FILER'S WITHDRAWAL (cerberus--fix-pipeline, interface C). bug close ID --note WORDS ends an open ticket closed
// with the note as its word, and its card row done with outcome closed, in one transaction. A card being walked is
// refused (stop it on its board first) and nothing changes; a ticket already ended answers its own line, exit 0,
// nothing written; a note past 500 characters is refused; and the closed ticket's key is free, so the same key files a
// new ticket. A scratch dispatcher home; tickets filed through the bug command; the walking state written by hand.

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { bug, bugHouse, exec, rows, said } from "../lib/bug_house.mjs";

const FILED = /^FILED ticket (\d+) — /m;
const TITLE = "Disk check is red";
const KEY = "check:box/disk";

async function fileOne(house) {
  const ran = await bug(house, ["file", "--title", TITLE, "--source", "cerberus", "--key", KEY], { input: "red for 61 minutes\n" });
  const m = ran.out.match(FILED);
  return m && ran.code === 0 ? Number(m[1]) : { ran };
}

const snapshot = async (house) =>
  JSON.stringify([await rows(house, "SELECT * FROM tickets ORDER BY id"), await rows(house, "SELECT * FROM cards ORDER BY id"), await rows(house, "SELECT id FROM card_notes ORDER BY id")]);

runCase(async (t) => {
  const house = await bugHouse(t, "bug-close");
  const id = await fileOne(house);
  if (typeof id !== "number") return cannotRun("the Cerberus ticket could not be filed — " + said(id.ran));
  const board = { id: "b-on", name: "Case board", repos: [house.repo], autonomy: true };
  const stamped = await bug(house, ["placed", String(id), "--result", "-"], { input: JSON.stringify({ board, card: { id: "c-1" } }) });
  const [placed] = await rows(house, "SELECT * FROM tickets WHERE id = ?", [id]);
  if (stamped.code !== 0 || !placed || placed.card_row === null) return cannotRun("the ticket could not be placed on a card — " + said(stamped));
  const wrong = [];

  await exec(house, "UPDATE cards SET state = 'walking' WHERE id = ?", [placed.card_row]);
  const walking = await snapshot(house);
  const refused = await bug(house, ["close", String(id), "--note", "moved"]);
  if (refused.code === 0 || !/being walked/.test(refused.out + refused.err)) wrong.push("a close while the card walks was not refused as being walked — " + said(refused));
  if ((await snapshot(house)) !== walking) wrong.push("the refused close changed the store");

  await exec(house, "UPDATE cards SET state = 'queued' WHERE id = ?", [placed.card_row]);
  const closed = await bug(house, ["close", String(id), "--note", "moved"]);
  if (closed.code !== 0 || !new RegExp("^CLOSED ticket " + id + " — " + TITLE + "$", "m").test(closed.out)) {
    wrong.push("the close did not print CLOSED ticket " + id + " — " + TITLE + " — " + said(closed));
  }
  const [ticket] = await rows(house, "SELECT * FROM tickets WHERE id = ?", [id]);
  const [card] = await rows(house, "SELECT * FROM cards WHERE id = ?", [placed.card_row]);
  if (!ticket || ticket.state !== "closed") wrong.push("the ticket reads " + JSON.stringify(ticket && ticket.state) + ", not closed");
  if (!card || card.state !== "done" || card.outcome !== "closed") wrong.push("its card reads " + JSON.stringify(card && { state: card.state, outcome: card.outcome }) + ", not done with outcome closed");

  const before = await snapshot(house);
  const again = await bug(house, ["close", String(id), "--note", "moved"]);
  if (again.code !== 0 || !(again.out + again.err).trim()) wrong.push("a second close did not answer its own line with exit 0 — " + said(again));
  if ((await snapshot(house)) !== before) wrong.push("a second close changed the store");

  const anew = await fileOne(house);
  if (typeof anew !== "number" || anew === id) wrong.push("the same key did not file a new ticket after the close — " + (typeof anew === "number" ? "it answered " + anew : said(anew.ran)));
  else {
    const long = await bug(house, ["close", String(anew), "--note", "x".repeat(501)]);
    const [still] = await rows(house, "SELECT state FROM tickets WHERE id = ?", [anew]);
    if (long.code === 0 || !still || still.state === "closed") wrong.push("a 501-character note was not refused — " + said(long));
  }
  const unknown = await bug(house, ["close", "99999", "--note", "moved"]);
  if (unknown.code === 0) wrong.push("an unknown id was not refused — " + said(unknown));

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("a walking card's close refused unchanged; the close ended the ticket closed and its card done/closed with its line; a second close exit 0 unchanged; the key filed anew; a long note and an unknown id refused");
});
