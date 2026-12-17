// protects: server/modules/lean-context/, server/modules/database/repositories/lean-store-deletes.db.ts, server/modules/database/repositories/session-deletion.ts
// writes: none
//
// The delete ledger through the real doors: sessionsDb.deleteSessionById announces the deleted id, the module writes it to
// lean_store_deletes and asks the stand-in DELETE /c/<id>. A ledger row left from before boot is drained at boot. A stopped
// service, a refused ready and a DELETE answered 500 each leave the row; an ok ready with 200 removes it. A chat that never had
// Lean is deleted the same way (no sweep to find it later). With the service coming back and no event, nothing is sent.

import { broken, held, runCase } from "../lib/case.mjs";
import { leanGround, settle, standIn, until } from "../lib/lean_module.mjs";

runCase(async (t: any) => {
  const service: any = await standIn(t);
  const ground: any = await leanGround(t, "lean-ledger", {
    service,
    beforeCreate: (database: any) => database.leanStoreDeletesDb.add("boot-left-over"),
  });
  if (ground.missing) return broken(ground.missing);
  const { hooks, database } = ground;
  if (!hooks) return broken("the runtime context carries no lean hooks");
  const wrong: string[] = [];
  const ledger = (): string[] => database.leanStoreDeletesDb.list();
  const asked = (id: string) => service.seen.includes(`DELETE /c/${id}`);
  const api = "https://api.anthropic.com";

  if (!(await until(() => asked("boot-left-over") && !ledger().includes("boot-left-over")))) {
    wrong.push("a ledger row left from before boot was not drained at boot (DELETE sent and row removed)");
  }

  await service.stop();
  const a = ground.newChat(true, false);
  const b = ground.newChat();
  database.sessionsDb.deleteSessionById(a);
  database.sessionsDb.deleteSessionById(b);
  if (!(await until(() => ledger().includes(a) && ledger().includes(b)))) wrong.push("with the service stopped, a deleted Lean chat and a deleted plain chat were not both put on the ledger");
  const down: any = await hooks.ready({ upstream: api });
  if (down?.ok !== false) wrong.push(`ready with the service stopped answered ${JSON.stringify(down)}`);
  await settle(150);
  if (!ledger().includes(a) || !ledger().includes(b)) wrong.push("a stopped service or a refused ready took a row off the ledger");

  await service.start();
  const before = service.seen.length;
  await settle(300);
  if (service.seen.length !== before) wrong.push(`with the service back and no event, ${service.seen.length - before} request(s) reached it: something drains on a clock`);

  const [bad, good] = ledger().filter((id) => id === a || id === b); // list order: the head row is the one the service refuses
  service.mode.deleteStatus = (id: string) => (id === bad ? 500 : 200);
  const up: any = await hooks.ready({ upstream: api });
  if (up?.ok !== true) wrong.push(`ready with the service back answered ${JSON.stringify(up)}`);
  if (!(await until(() => asked(bad) && asked(good) && !ledger().includes(good)))) wrong.push("with the ledger's first row refused 500, the row behind it was not asked and cleared: one refused row holds back every later delete");
  await settle(150);
  if (!ledger().includes(bad)) wrong.push("a DELETE answered 500 removed its row from the ledger");

  service.mode.deleteStatus = 200;
  const again: any = await hooks.ready({ upstream: api });
  if (again?.ok !== true) wrong.push(`the second ok ready answered ${JSON.stringify(again)}`);
  if (!(await until(() => !ledger().includes(a) && !ledger().includes(b)))) wrong.push("DELETE answered 200 did not take both rows off the ledger");

  const c = ground.newChat(true, true);
  database.sessionsDb.deleteSessionById(c);
  if (!(await until(() => asked(c) && !ledger().includes(c)))) wrong.push("a chat deleted while the service was up was not sent DELETE and cleared from the ledger");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("a boot-time row drained; two deleted chats stayed on the ledger through a stopped service and a refused ready, the one answered 500 stayed while the one behind it left, and it left on a 200; nothing was sent with no event; a chat deleted with the service up was cleared at once");
});