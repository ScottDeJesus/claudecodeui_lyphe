// protects: server/modules/daybook-feedback/daybook-feedback.acts.ts, server/modules/daybook-feedback/daybook-feedback.module.ts
// writes: none
//
// The module is built over a stand-in Daybook (cases/lib/daybook_feedback_rig.mjs) holding a waiting note, a decided note, a
// missing one and one whose first outcome write fails. Set aside answers before the lane's rows would (the acts are registered
// first), reads the note, and writes the decision as the operator. It never runs a Bug or a Feature verb: those would file a
// ticket and a card, so this case presses the one act that makes nothing but its record.

import { broken, held, runCase } from "../lib/case.mjs";
import { laneRig, OPERATOR, SECRET } from "../lib/daybook_feedback_rig.mjs";

const STANDING = { act: "aside", ref: null, title: null, note: "earlier", by: "cerberus", at: "2026-12-17T00:00:00Z" };

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const rig = await laneRig(t, {
    notes: [1, 4, 5, 6].map((id) => ({ id, words: "w" + id, outcome: null as any })).concat([{ id: 2, words: "w2", outcome: STANDING as any }]),
    failOutcomeOnce: [4],
  });
  if (!rig) return broken("server/modules/daybook-feedback/index.ts is not there");
  const wrong: string[] = [];
  const is = (label: string, ok: boolean, saw: unknown) => { if (!ok) wrong.push(label + " (saw " + JSON.stringify(saw) + ")"); };
  const writes = (id: number) => rig.log.filter((x: any) => x.method === "POST" && x.path === "/notes/" + id + "/outcome");

  const a = await rig.call("POST", "/notes/1/aside", { note: "handled" });
  is("a first Set aside answers 201 {outcome}", a.status === 201 && a.json?.outcome?.act === "aside", [a.status, a.text.slice(0, 120)]);
  const w = writes(1);
  is("it wrote one decision {act aside, ref null, title null, note}", w.length === 1 && w[0].body?.act === "aside" && w[0].body?.ref === null && w[0].body?.title === null && w[0].body?.note === "handled", w.map((x: any) => x.body));
  is("the write carried the secret and the operator's login", w.length === 1 && w[0].headers["x-internal-secret"] === SECRET && Object.values(w[0].headers).includes(OPERATOR), w.map((x: any) => Object.keys(x.headers)));

  const again = await rig.call("POST", "/notes/1/aside", { note: "again" });
  is("a second press answers 409 decided with the standing outcome", again.status === 409 && again.json?.error === "decided" && again.json?.outcome?.act === "aside", [again.status, again.text.slice(0, 120)]);
  is("the second press wrote nothing", writes(1).length === 1, writes(1).length);

  const decided = await rig.call("POST", "/notes/2/aside", {});
  is("a note that holds an outcome answers 409 with it", decided.status === 409 && decided.json?.outcome?.note === "earlier", [decided.status, decided.text.slice(0, 120)]);
  is("and writes nothing", writes(2).length === 0, writes(2).length);

  const missing = await rig.call("POST", "/notes/3/aside", {});
  is("a missing note answers the Daybook's 404", missing.status === 404, missing.status);
  is("and writes nothing", writes(3).length === 0, writes(3).length);

  const long = await rig.call("POST", "/notes/5/aside", { note: "x".repeat(501) });
  is("a line of 501 characters is refused", long.status >= 400 && long.status < 500 && long.status !== 404, long.status);
  is("and nothing is written", writes(5).length === 0, writes(5).length);

  const bare = await rig.call("POST", "/notes/6/aside", {});
  is("the line is optional: no body answers 201", bare.status === 201, [bare.status, bare.text.slice(0, 120)]);

  const failed = await rig.call("POST", "/notes/4/aside", { note: "n" });
  is("a press whose write failed is not a 201", failed.status >= 400, failed.status);
  const retry = await rig.call("POST", "/notes/4/aside", { note: "n" });
  is("the next press records it, 201", retry.status === 201, [retry.status, retry.text.slice(0, 120)]);
  if (wrong.length > 0) return broken(wrong.slice(0, 4).join("; "));
  return held("aside: 201 with one write as the operator, 409 on a second press and on a decided note with no write, a 404 passed through, 501 chars refused unwritten, the line optional, a failed write recorded by the next press");
});
