// A write of an attachment that rolls back leaves nothing on disk: with the audit append (recordEvent) or the
// row insert forced to throw on attachment.added, addAttachment and addAttachmentFromPath throw and leave no
// row and no file under <attachmentsRoot>/<cardId>/. A file that cannot be written (a plain file stands where
// the card's folder goes) leaves no row and no attachment.added event. An unforced add still stores the row,
// its one event and the file's exact bytes.
//
// The database and the attachment root are this case's own scratch folder (KANBAN_ATTACHMENTS_ROOT).
//
// protects: server/modules/kanban/kanban-attachments.service.ts
// writes: none

import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const WHERE = "kanban-attachments.service.ts";
// The eight-byte PNG signature and one IHDR chunk: enough for the content sniff, which reads the header.
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("0000000d49484452000000010000000108060000001f15c489", "hex"),
]);

async function filesUnder(folder: string): Promise<string[]> {
  try {
    return await readdir(folder);
  } catch (error: any) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") return [];
    throw error;
  }
}

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const folder: string = await scratchDir(t, "attach-no-orphan");
  const root = path.join(folder, "attachments");
  process.env.DATABASE_PATH = path.join(folder, "auth.db");
  process.env.KANBAN_ATTACHMENTS_ROOT = root;
  const shot = path.join(folder, "shot.png");
  await writeFile(shot, PNG);

  const database: any = await import("../../server/modules/database/index.ts");
  await database.initializeDatabase();
  const events = database.kanbanEventsDb;
  const rows = database.kanbanChecklistDb;
  if (typeof events?.recordEvent !== "function" || typeof rows?.insertAttachment !== "function") {
    throw new Error("the database barrel no longer hands out kanbanEventsDb.recordEvent and kanbanChecklistDb.insertAttachment");
  }
  const kanban: any = await import("../../server/modules/kanban/index.ts");
  const attachments = kanban.kanbanAttachmentsService;
  const board = kanban.kanbanBoardsService.createBoard({ name: "case board" });
  const newCard = (title: string) => kanban.kanbanCardsService.createCard(board.id, { title });
  const rowCount = (cardId: string) => kanban.kanbanCardsService.getCard(cardId).attachments.length;
  const addedEvents = (cardId: string) =>
    events.listEvents({ cardId }).filter((event: { kind: string }) => event.kind === "attachment.added").length;
  const wrong: string[] = [];

  const originalRecord = events.recordEvent;
  const originalInsert = rows.insertAttachment;
  t.defer(() => {
    events.recordEvent = originalRecord;
    rows.insertAttachment = originalInsert;
  });

  // One forced failure: the patched door throws on attachment.added only, and `fired` proves the throw reached the write.
  async function forced(label: string, door: "recordEvent" | "insertAttachment", call: (cardId: string) => unknown) {
    const card = newCard(label);
    let fired = false;
    if (door === "recordEvent") {
      events.recordEvent = function (input: { kind: string }) {
        if (input.kind === "attachment.added") { fired = true; throw new Error("case: forced recordEvent failure"); }
        return originalRecord.call(this, input);
      };
    } else {
      rows.insertAttachment = function () { fired = true; throw new Error("case: forced insertAttachment failure"); };
    }
    let threw = false;
    try { call(card.id); } catch { threw = true; }
    events.recordEvent = originalRecord;
    rows.insertAttachment = originalInsert;
    if (!fired) throw new Error(`the forced ${door} failure never reached the write (${label}): the patch did not take`);
    if (!threw) wrong.push(`${WHERE} ${label}: a ${door} failure did not make the add throw`);
    const left = await filesUnder(path.join(root, card.id));
    if (left.length > 0) wrong.push(`${WHERE} ${label}: a ${door} failure rolled the row back but left ${left.length} file(s) (${left.join(", ")}) under the card's attachment folder`);
    const count = rowCount(card.id);
    if (count !== 0) wrong.push(`${WHERE} ${label}: a ${door} failure left ${count} attachment row(s)`);
  }

  await forced("addAttachment", "recordEvent", (id) => attachments.addAttachment(id, { filename: "a.png", mime: "image/png", bytes: PNG }));
  await forced("addAttachment", "insertAttachment", (id) => attachments.addAttachment(id, { filename: "b.png", mime: "image/png", bytes: PNG }));
  await forced("addAttachmentFromPath", "recordEvent", (id) => attachments.addAttachmentFromPath(id, shot));

  // The file itself cannot be written: a plain file stands where the card's folder goes.
  const blocked = newCard("blocked");
  await mkdir(root, { recursive: true });
  await writeFile(path.join(root, blocked.id), "not a folder");
  let blockedThrew = false;
  try { attachments.addAttachment(blocked.id, { filename: "c.png", mime: "image/png", bytes: PNG }); } catch { blockedThrew = true; }
  if (!blockedThrew) wrong.push(`${WHERE} addAttachment: a file that could not be written did not make the add throw`);
  if (rowCount(blocked.id) !== 0) wrong.push(`${WHERE} addAttachment: a failed file write left an attachment row`);
  if (addedEvents(blocked.id) !== 0) wrong.push(`${WHERE} addAttachment: a failed file write left an attachment.added event`);

  // An unforced add still lands all three.
  const plain = newCard("plain");
  const added = attachments.addAttachment(plain.id, { filename: "d.png", mime: "image/png", bytes: PNG });
  if (rowCount(plain.id) !== 1) wrong.push(`${WHERE} addAttachment: an unforced add left ${rowCount(plain.id)} rows, not 1`);
  if (addedEvents(plain.id) !== 1) wrong.push(`${WHERE} addAttachment: an unforced add left ${addedEvents(plain.id)} attachment.added events, not 1`);
  const file = attachments.resolveAttachmentFile(plain.id, added?.id);
  const stored = file ? await readFile(file.path).catch(() => null) : null;
  if (!stored || !stored.equals(PNG)) wrong.push(`${WHERE} addAttachment: an unforced add did not store the file's exact bytes`);

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("a recordEvent or insertAttachment failure leaves no row and no file (addAttachment and addAttachmentFromPath); a failed file write leaves no row and no event; an unforced add stores row, event and bytes");
});