// protects: server/modules/lean-context/, server/modules/database/repositories/sessions.db.ts
// writes: none
//
// launchFor reads the chat's row at every ask: lean not 1 (NULL, 0, a row that is not there) is off even on a remote node;
// lean 1 on a remote node is off WITH the remote line (a refusal the runtime ends the turn on); lean 1 here is on with
// http://<LEAN_CONTEXT_ADDR> (default 127.0.0.1:18470) and the row's lean_drop_thinking. The row is flipped between asks.
// Scratch database (lib/lean_module.mjs), no service asked, nothing written outside scratch.

import { broken, held, runCase } from "../lib/case.mjs";
import { LINES, leanGround } from "../lib/lean_module.mjs";

runCase(async (t: any) => {
  const ground: any = await leanGround(t, "lean-launch-for", { defaultAddr: true });
  if (ground.missing) return broken(ground.missing);
  const { hooks, database } = ground;
  if (!hooks) return broken("the runtime context carries no lean hooks");
  const wrong: string[] = [];
  const ask = (id: string, onNode = false) => hooks.launchFor({ appSessionId: id, onNode });
  const offPlain = (a: any, what: string) => {
    if (a?.on !== false || a?.refusal !== undefined) wrong.push(`${what} answered ${JSON.stringify(a)}, not {on:false}`);
  };

  const id = ground.newChat();
  offPlain(await ask(id), "a row with lean NULL");
  offPlain(await ask(id, true), "a remote row with lean NULL");
  offPlain(await ask(crypto.randomUUID()), "a chat with no row");

  database.sessionsDb.setSessionLean(id, false, true);
  offPlain(await ask(id), "lean 0");
  offPlain(await ask(id, true), "a remote chat with lean 0");

  database.sessionsDb.setSessionLean(id, true, true);
  const remote: any = await ask(id, true);
  if (remote?.on !== false || remote?.refusal !== LINES.REMOTE) wrong.push(`lean 1 on a node answered ${JSON.stringify(remote)}, not off with the remote line`);

  const on: any = await ask(id);
  if (on?.on !== true || on.serviceUrl !== "http://127.0.0.1:18470" || on.dropThinking !== true) {
    wrong.push(`lean 1 here with drop thinking answered ${JSON.stringify(on)}, not {on:true, serviceUrl:http://127.0.0.1:18470, dropThinking:true}`);
  }

  database.sessionsDb.setSessionLean(id, true, false);
  const plain: any = await ask(id);
  if (plain?.on !== true || plain.dropThinking !== false) wrong.push(`after drop thinking was turned off the answer was ${JSON.stringify(plain)}`);

  database.sessionsDb.setSessionLean(id, false, false);
  offPlain(await ask(id), "lean turned back to 0");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("NULL, 0 and a missing row launched off; lean 1 remote was off with the remote line; lean 1 here was on at 127.0.0.1:18470 carrying the row's drop-thinking word, and a flip of the row showed at the next ask");
});