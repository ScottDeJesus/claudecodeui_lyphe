// protects: server/modules/rules/rules.module.ts, server/modules/rules/rules.routes.ts, server/shared/paced-hint.service.ts, server/modules/websocket/services/websocket-state.service.ts
// writes: none
// The Rules screen reads its lists again on rules_changed instead of on a clock, so the lane must say it when a removal took
// something away, and only then: a written removal and a retire each reach every open socket as { kind: 'rules_changed', at }
// within a second; reads, a 409 resend, a 404 source and a 404 retire say nothing; two removals back to back inside the 500 ms
// gap become one trailing frame no sooner than 500 ms after the one before. The ground is the scratch HOME and stand-in docstore
// of lib/rules_lane.mjs; the socket is a stand-in in the real registry, removed when the case ends.

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";
import { OTHER_TOKEN, RULE_TOKEN, call, rulesGround, serveRouter } from "../lib/rules_lane.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const MODULE = "server/modules/rules/index.ts";
const STATE = "server/modules/websocket/services/websocket-state.service.ts";
const GAP_MS = 500;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

runCase(async (t: any) => {
  const ground = await rulesGround(t, "rules-hint");
  let mod: any;
  let state: any;
  try {
    state = await import(pathToFileURL(path.join(REPO, STATE)).href);
    mod = await import(pathToFileURL(path.join(REPO, MODULE)).href);
  } catch (error: any) {
    return broken(MODULE + " does not load — " + String(error?.message ?? error).split("\n")[0]);
  }
  if (typeof mod.createRulesModule !== "function") return broken(MODULE + " exports no createRulesModule");
  const heard: Array<{ frame: any; at: number }> = [];
  const socket = {
    readyState: state.WS_OPEN_STATE,
    send: (text: string) => {
      try {
        const frame = JSON.parse(text);
        if (frame?.kind === "rules_changed") heard.push({ frame, at: Date.now() });
      } catch { /* not a frame this case reads */ }
    },
  };
  state.connectedClients.add(socket);
  t.defer(() => state.connectedClients.delete(socket));
  const base = await serveRouter(t, mod.createRulesModule());
  const waitFor = async (count: number, ms: number) => {
    const start = Date.now();
    while (heard.length < count && Date.now() - start < ms) await sleep(20);
    return Date.now() - start;
  };

  const listed = await call(base, "GET", "/written");
  const sources = listed.json?.sources ?? [];
  const idOf = (index: number, title: string) => (sources[index]?.rules ?? []).find((rule: any) => rule?.title === title)?.id;
  const alpha = idOf(0, "Alpha rule");
  const first = idOf(1, "First");
  const second = idOf(1, "Second");
  if (listed.status !== 200 || !alpha || !first || !second) return broken("GET /written did not list the case's rules: " + listed.status + " " + JSON.stringify(listed.json).slice(0, 200));
  await call(base, "GET", "/docstore");
  await call(base, "GET", "/docstore/" + RULE_TOKEN);
  await call(base, "GET", "/hooks");
  await sleep(400);
  if (heard.length > 0) return broken("reads sent " + heard.length + " rules_changed");

  const removed = await call(base, "DELETE", "/written/claude/" + encodeURIComponent(alpha));
  if (removed.status !== 200) return broken("the written DELETE answered " + removed.status);
  const firstAfter = await waitFor(1, 1000);
  if (heard.length !== 1) return broken("no rules_changed within a second of a written removal");

  const refusals: Array<[string, string, number]> = [
    ["DELETE", "/written/claude/" + encodeURIComponent(alpha), 409],
    ["DELETE", "/written/nowhere/x-0", 404],
    ["DELETE", "/docstore/" + OTHER_TOKEN, 404],
  ];
  for (const [verb, route, status] of refusals) {
    const answered = await call(base, verb, route);
    if (answered.status !== status) return broken(verb + " " + route + " answered " + answered.status + ", not " + status);
  }
  await sleep(GAP_MS + 400);
  if (heard.length !== 1) return broken("a 409 resend, a 404 source and a 404 retire sent " + (heard.length - 1) + " rules_changed");

  const retired = await call(base, "DELETE", "/docstore/" + RULE_TOKEN);
  if (retired.status !== 200) return broken("the retire answered " + retired.status);
  const retireAfter = await waitFor(2, 1000);
  if (heard.length !== 2) return broken("no rules_changed within a second of a retire");

  const one = await call(base, "DELETE", "/written/rules/" + encodeURIComponent(first));
  const two = await call(base, "DELETE", "/written/rules/" + encodeURIComponent(second));
  if (one.status !== 200 || two.status !== 200) return broken("the back-to-back removals answered " + one.status + " and " + two.status);
  await sleep(GAP_MS + 1000);
  if (heard.length !== 3) return broken("the back-to-back pair sent " + (heard.length - 2) + " rules_changed, not one");
  const spacing = heard[2].frame.at - heard[1].frame.at;
  if (spacing < GAP_MS - 5) return broken("the pair's frame came " + spacing + " ms after the retire's, inside the 500 ms gap");
  const odd = heard.find(({ frame }) => Object.keys(frame).sort().join(",") !== "at,kind" || typeof frame.at !== "number");
  if (odd) return broken("a rules_changed is not exactly { kind, at }: " + JSON.stringify(odd.frame));
  return held("reads and three refusals sent nothing; the written removal sent rules_changed after " + firstAfter + " ms, the retire after " + retireAfter + " ms; the back-to-back pair one frame " + spacing + " ms after the retire's");
});
