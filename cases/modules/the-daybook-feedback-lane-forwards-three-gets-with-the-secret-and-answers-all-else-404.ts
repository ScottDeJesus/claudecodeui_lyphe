// protects: server/modules/daybook-feedback/daybook-feedback.routes.ts, server/modules/daybook-feedback/daybook-feedback.module.ts, server/shared/shadow-connector-lane-router.ts
// writes: none
//
// CloudCLI's daybook-feedback module is built over a stand-in Daybook (cases/lib/daybook_feedback_rig.mjs) and a scratch env
// file, mounted as server/index.ts mounts it with the operator signed in. Its three rows reach the stand-in with the secret;
// every other method and path is the lane's own 404 and never leaves; a bad id or state is refused before a byte leaves.

import { broken, held, runCase } from "../lib/case.mjs";
import { laneRig, SECRET } from "../lib/daybook_feedback_rig.mjs";

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const rig = await laneRig(t, { notes: [{ id: 12, words: "hello", outcome: null }] });
  if (!rig) return broken("server/modules/daybook-feedback/index.ts is not there");
  const wrong: string[] = [];
  const is = (label: string, ok: boolean, saw: unknown) => { if (!ok) wrong.push(label + " (saw " + JSON.stringify(saw) + ")"); };

  const list = await rig.call("GET", "/notes?state=all");
  is("GET /notes?state=all answers the upstream's 200 list", list.status === 200 && Array.isArray(list.json?.notes), [list.status, list.text.slice(0, 80)]);
  const one = await rig.call("GET", "/notes/12");
  is("GET /notes/12 answers the note", one.status === 200 && one.json?.id === 12, [one.status, one.text.slice(0, 80)]);

  const forwarded = rig.log.length;
  const refused: Array<[string, string, unknown?]> = [["GET", "/notes/12345678901"], ["GET", "/notes/abc"], ["GET", "/notes?state=bogus"]];
  for (const [m, p, b] of refused) { const r = await rig.call(m, p, b); is(m + " " + p + " is refused", r.status >= 400 && r.status < 500, r.status); }
  const notFound: Array<[string, string, unknown?]> = [["GET", "/nope"], ["POST", "/notes", { words: "x" }], ["POST", "/notes/5/outcome", { act: "aside", ref: null, title: null, note: null }], ["PUT", "/notes/12", {}], ["DELETE", "/notes/12"]];
  for (const [m, p, b] of notFound) { const r = await rig.call(m, p, b); is(m + " " + p + " is the lane's own 404", r.status === 404, r.status); }
  is("nothing but the two valid reads left the lane", rig.log.length === forwarded, rig.log.slice(forwarded).map((x: any) => x.method + " " + x.path));

  const ctl = new AbortController();
  const feed = await fetch(rig.base + "/feed", { signal: ctl.signal });
  const reader = feed.body!.getReader();
  const first = new TextDecoder().decode((await reader.read()).value ?? new Uint8Array());
  is("GET /feed relays the upstream's ': connected'", feed.status === 200 && first.includes(": connected"), [feed.status, first]);
  ctl.abort(); await reader.cancel().catch(() => undefined);
  const stop = Date.now() + 3000;
  while (rig.feeds.open > 0 && Date.now() < stop) await new Promise((r) => setTimeout(r, 50));
  is("the upstream feed closes with the browser's", rig.feeds.open === 0, rig.feeds.open);

  const seen = rig.log.map((x: any) => x.method + " " + x.path + (x.query.state ? "?state=" + x.query.state : ""));
  is("the stand-in saw exactly the three valid reads, as upstream paths", JSON.stringify(seen) === JSON.stringify(["GET /notes?state=all", "GET /notes/12", "GET /feed"]), seen);
  is("each carried the secret as X-Internal-Secret", rig.log.every((x: any) => x.headers["x-internal-secret"] === SECRET), rig.log.map((x: any) => typeof x.headers["x-internal-secret"]));
  if (wrong.length > 0) return broken(wrong.slice(0, 4).join("; "));
  return held("three valid GETs forwarded with the secret to /api/internal/feedback; /nope, POST /notes, POST /notes/:id/outcome, PUT and DELETE answer 404 unforwarded; a bad id or state is refused unforwarded; the feed relays and closes with the browser");
});
