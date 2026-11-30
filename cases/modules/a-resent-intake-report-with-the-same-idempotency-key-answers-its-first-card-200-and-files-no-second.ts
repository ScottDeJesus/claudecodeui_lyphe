// A report the door filed, sent again with the same Idempotency-Key, answers the first card 200 and files no second:
// in sequence and as two sends at the same instant; the key is the board's own (another board files its own card),
// keyless sends still file a card each, and a malformed key is refused 400 with nothing filed. Driven over HTTP
// against the real router on a throwaway listener, a scratch board database and a scratch intake secret file.
//
// protects: server/modules/kanban-intake/kanban-intake.routes.ts, server/modules/kanban/kanban-cards.service.ts, server/modules/database/kanban-schema.ts, server/modules/database/migrations.ts
// writes: none

import http from "node:http";
import path from "node:path";
import { writeFile } from "node:fs/promises";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { placingRig, quietJournal } from "../lib/board_placing.mjs";

const ROUTES = "server/modules/kanban-intake/kanban-intake.routes.ts";
const SERVICE = "server/modules/kanban/kanban-cards.service.ts";
const SCHEMA = "server/modules/database/kanban-schema.ts";
const SECRET = "case-intake-secret-" + "a1".repeat(20);
const KEY = "case-report-0001-user-42";
const RACE_KEY = "case-report-0002-user-42";

function keyColumnOf(db: any): string | null {
  for (const i of db.prepare("PRAGMA index_list(kanban_cards)").all() as any[]) {
    if (!i.unique) continue;
    const cols = (db.prepare("PRAGMA index_info(\"" + String(i.name).replace(/"/g, '""') + "\")").all() as any[]).map((c) => c.name);
    if (!cols.includes("board_id")) continue;
    const other = cols.filter((c: string) => c !== "board_id" && c !== "id");
    if (other.length === 1) return other[0];
  }
  return null;
}

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const rig = await placingRig(t, "intake-idempotency", {});
  const envFile = path.join(rig.folder, "eis.env");
  await writeFile(envFile, "KANBAN_INTAKE_SECRET=" + SECRET + "\n");
  process.env.KANBAN_INTAKE_ENV_FILE = envFile;
  quietJournal(t);
  const { database, kanban } = await rig.open();
  const routes: any = await import("../../server/modules/kanban-intake/kanban-intake.routes.ts");
  const { default: express } = await import("express");
  const boards: any = (kanban as any).kanbanBoardsService;
  if (!boards || typeof routes.createKanbanIntakeRouter !== "function") return cannotRun("no boards service or no createKanbanIntakeRouter to drive");
  const db: any = database.getConnection();

  const app = express();
  app.use(express.json());
  app.use("/api/kanban-intake", routes.createKanbanIntakeRouter());
  app.use((err: any, _q: any, res: any, _n: any) => res.status(err?.statusCode ?? err?.status ?? 500).json({ error: String(err?.message ?? err) }));
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  t.defer(() => new Promise<void>((r) => { server.closeAllConnections?.(); server.close(() => r()); }));
  const port = (server.address() as any).port;
  const post = async (body: any, key?: string) => {
    const headers: Record<string, string> = { "content-type": "application/json", "x-kanban-intake-secret": SECRET };
    if (key !== undefined) headers["idempotency-key"] = key;
    const r = await fetch("http://127.0.0.1:" + port + "/api/kanban-intake/cards", { method: "POST", headers, body: JSON.stringify(body) });
    let json: any = null;
    try { json = await r.json(); } catch {}
    return { status: r.status, card: json?.card ?? null, error: json?.error ?? "" };
  };
  const cardsOn = (id: string) => (db.prepare("SELECT id FROM kanban_cards WHERE board_id = ?").all(id) as any[]).map((r) => r.id);
  const count = () => (db.prepare("SELECT COUNT(*) AS n FROM kanban_cards").get() as any).n;
  const wrong: string[] = [];

  const keyColumn = keyColumnOf(db);
  if (!keyColumn) wrong.push(SCHEMA + ": kanban_cards has no unique index pairing board_id with a key column");

  const a = boards.createBoard({ name: "Case intake board A", repos: [] });
  const b = boards.createBoard({ name: "Case intake board B", repos: [] });
  const c = boards.createBoard({ name: "Case intake board C", repos: [] });
  const report = { boardId: a.id, title: "The save button does nothing", description: "Pressed save, nothing.", tags: ["bug"], reporter: "Case Person", status: "not_ready" };

  const first = await post(report, KEY);
  if (first.status !== 201 || !first.card?.id) {
    wrong.push(ROUTES + ": the first keyed send answered " + first.status + " " + first.error);
  } else {
    const row: any = db.prepare("SELECT * FROM kanban_cards WHERE id = ?").get(first.card.id);
    if (!Object.values(row ?? {}).includes(KEY)) wrong.push(SERVICE + ": the card filed with Idempotency-Key " + KEY + " holds the key in no kanban_cards column");
    const again = await post({ ...report, tags: ["bug", "case-extra"] }, KEY);
    if (again.status !== 200) wrong.push(ROUTES + ": the resend with the same key answered " + again.status + ", not 200");
    if (again.card?.id !== first.card.id) wrong.push(ROUTES + " / " + SERVICE + ": the resend answered card " + (again.card?.id ?? "none") + ", not the first card " + first.card.id);
    const onA = cardsOn(a.id).length;
    if (onA !== 1) wrong.push(ROUTES + " / " + SERVICE + ": board A holds " + onA + " cards after one report sent twice");
    const created = (db.prepare("SELECT COUNT(*) AS n FROM kanban_events WHERE kind = 'card.created' AND board_id = ?").get(a.id) as any).n;
    if (created !== 1) wrong.push(SERVICE + ": one report sent twice wrote " + created + " card.created events");
    const tags = (db.prepare("SELECT tag FROM kanban_card_tags WHERE card_id = ? ORDER BY tag").all(first.card.id) as any[]).map((r) => r.tag);
    if (JSON.stringify(tags) !== '["bug"]') wrong.push(ROUTES + ": after the resend the first card carries tags " + JSON.stringify(tags) + ", not [\"bug\"]");
  }

  const raced = await Promise.all([post({ ...report, title: "Raced report" }, RACE_KEY), post({ ...report, title: "Raced report" }, RACE_KEY)]);
  const statuses = raced.map((r) => r.status).sort().join(",");
  const racedCards = (db.prepare("SELECT COUNT(*) AS n FROM kanban_cards WHERE board_id = ? AND title LIKE '%Raced report'").get(a.id) as any).n;
  if (statuses !== "200,201" || racedCards !== 1) wrong.push(ROUTES + " / " + SERVICE + ": two sends at once with one key answered " + statuses + " and filed " + racedCards + " cards, not 200,201 and 1");

  const elsewhere = await post({ ...report, boardId: b.id }, KEY);
  const onB = cardsOn(b.id).length;
  if (elsewhere.status !== 201 || onB !== 1 || (first.card?.id && elsewhere.card?.id === first.card.id)) wrong.push(SERVICE + ": the same key on another board answered " + elsewhere.status + " card " + (elsewhere.card?.id ?? "none") + " with " + onB + " cards there, not its own card 201");

  const k1 = await post({ ...report, boardId: c.id });
  const k2 = await post({ ...report, boardId: c.id });
  const onC = cardsOn(c.id).length;
  if (k1.status !== 201 || k2.status !== 201 || onC !== 2) wrong.push(ROUTES + ": two sends with no key answered " + k1.status + "," + k2.status + " and filed " + onC + " cards, not 201,201 and 2");

  const bad: [string, string][] = [["15 characters", "a".repeat(15)], ["129 characters", "a".repeat(129)], ["a space in it", "case report 0003 user 42"]];
  for (const [label, key] of bad) {
    const before = count();
    const r = await post({ ...report, title: "Bad key " + label }, key);
    const filed = count() - before;
    if (r.status !== 400 || filed !== 0) wrong.push(ROUTES + ": a key of " + label + " answered " + r.status + " and filed " + filed + " cards, not 400 and none");
  }

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("keyed send 201 then resend 200 with the same card, one card, one card.created, tags kept, key stored in " + keyColumn + "; a racing pair answered 200,201 with one card; the key on board B filed B's own card; two keyless sends filed two cards; three malformed keys answered 400 and filed none");
});
