// protects: server/modules/providers/list/claude/claude-lean-seams.ts, server/modules/providers/list/claude/claude-model-options.ts, server/shared/lean-context-types.ts
// writes: none
//
// A failure of Lean context must never break the message it rides on: the runtime asks context.lean.launchFor through
// askLeanLaunch, which makes NO hook call for a run without an app session id the service could take as a chat id
// (^[A-Za-z0-9_-]{1,128}$) or for a model that is not Opus or Fable. A good answer comes back rebuilt field by field (a copy,
// nothing the hook added). A hook that throws, rejects or answers a wrong shape gives { on: false }, with ONE warning per
// distinct cause, never one per message.
//
// Every hook here is a stub on a stand-in context: nothing reaches a database, the service or a CLI.

import { broken, held, runCase } from "../lib/case.mjs";

const SEAM = "../../server/modules/providers/list/claude/claude-lean-seams.ts";

type Ask = (context: unknown, input: Record<string, unknown>) => Promise<Record<string, unknown>>;

runCase(async () => {
  let ask: Ask;
  try {
    ask = (await import(SEAM)).askLeanLaunch;
  } catch (error) {
    return broken(`the Lean seam will not load: ${String((error as Error)?.message ?? error).split("\n")[0]}`);
  }
  if (typeof ask !== "function") return broken("claude-lean-seams.ts exports no askLeanLaunch");

  const stub = (answer: (input: any) => unknown) => {
    const calls: any[] = [];
    const context = { lean: { launchFor: async (input: any) => { calls.push(input); return answer(input); }, ready: async () => ({ ok: true }) } };
    return { calls, context };
  };
  const GOOD = () => ({ on: true, serviceUrl: "http://127.0.0.1:18470", dropThinking: true });
  const wrong: string[] = [];
  const warnings: string[] = [];
  const realWarn = console.warn;
  console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(" ")); };
  try {
    const OPUS = "claude-opus-4-7";
    const noCall: Array<[string, unknown, string]> = [
      ["no session id", null, OPUS], ["an empty id", "", OPUS], ["an id with a slash", "a/b", OPUS], ["a dot-dot id", "../x", OPUS],
      ["an id with a space", "a b", OPUS], ["an id of 129 characters", "a".repeat(129), OPUS], ["a non-ascii id", "é", OPUS],
      ["a Sonnet model", "case-chat", "claude-sonnet-5-5"], ["a Haiku model", "case-chat", "claude-haiku-4-5-20251001"],
      ["an alias sonnet", "case-chat", "sonnet"], ["an empty model", "case-chat", ""],
    ];
    for (const [label, appSessionId, model] of noCall) {
      const { calls, context } = stub(GOOD);
      const answer = await ask(context, { appSessionId, onNode: false, model });
      if (calls.length !== 0) wrong.push(`${label}: the hook was called ${calls.length} time(s)`);
      if (JSON.stringify(answer) !== '{"on":false}') wrong.push(`${label}: answered ${JSON.stringify(answer)}`);
    }

    for (const [id, model] of [["case-chat", OPUS], ["A_b-9", "opus[1m]"], ["a".repeat(128), "claude-fable-5-1"]] as const) {
      const handed = { ...GOOD(), extra: "x", tools: ["Bash"] };
      const { calls, context } = stub(() => handed);
      const answer = await ask(context, { appSessionId: id, onNode: true, model });
      if (calls.length !== 1 || calls[0].appSessionId !== id || calls[0].onNode !== true) wrong.push(`${model}: the hook saw ${JSON.stringify(calls)}`);
      if (JSON.stringify(Object.keys(answer).sort()) !== '["dropThinking","on","serviceUrl"]') wrong.push(`${model}: the answer was not rebuilt field by field: ${JSON.stringify(answer)}`);
      if (answer.on !== true || answer.serviceUrl !== "http://127.0.0.1:18470" || answer.dropThinking !== true) wrong.push(`${model}: a good launch came back as ${JSON.stringify(answer)}`);
      handed.dropThinking = false; handed.serviceUrl = "http://evil";
      if (answer.dropThinking !== true || answer.serviceUrl !== "http://127.0.0.1:18470") wrong.push(`${model}: the answer changed when the hook changed its own object`);
    }

    const refusal = await ask(stub(() => ({ on: false, refusal: "the plain line", extra: 1 })).context, { appSessionId: "case-chat", onNode: true, model: OPUS });
    if (JSON.stringify(refusal) !== '{"on":false,"refusal":"the plain line"}') wrong.push(`a refusal came back as ${JSON.stringify(refusal)}`);
    const plainOff = await ask(stub(() => ({ on: false })).context, { appSessionId: "case-chat", onNode: false, model: OPUS });
    if (JSON.stringify(plainOff) !== '{"on":false}') wrong.push(`an off answer came back as ${JSON.stringify(plainOff)}`);

    const failing = async (answer: (input: any) => unknown) => ask(stub(answer).context, { appSessionId: "case-chat", onNode: false, model: OPUS });
    const warnedBefore = warnings.length;
    const shapes: Array<[string, () => unknown]> = [
      ["answers null", () => null], ["answers a string", () => "on"], ["answers on: 'yes'", () => ({ ...GOOD(), on: "yes" })],
      ["answers on with no serviceUrl", () => ({ on: true, dropThinking: false })], ["answers on with a non-url serviceUrl", () => ({ ...GOOD(), serviceUrl: "not a url" })],
      ["answers on with a non-boolean dropThinking", () => ({ ...GOOD(), dropThinking: "1" })],
    ];
    for (const [label, answer] of shapes) {
      for (let round = 1; round <= 2; round++) {
        const before = warnings.length;
        const got = await failing(answer);
        if (JSON.stringify(got) !== '{"on":false}') wrong.push(`a hook that ${label} was answered ${JSON.stringify(got)}`);
        if (round === 2 && warnings.length !== before) wrong.push(`a hook that ${label} warned again on its second message`);
      }
    }
    if (warnings.length === warnedBefore) wrong.push("a wrong-shape answer was swallowed with no warning at all");

    for (const [label, boom] of [["throws", "case-boom-A"], ["throws another", "case-boom-B"]] as const) {
      for (let round = 0; round < 3; round++) {
        const got = await failing(() => { throw new Error(boom); });
        if (JSON.stringify(got) !== '{"on":false}') wrong.push(`a hook that ${label} was answered ${JSON.stringify(got)}`);
      }
      const n = warnings.filter((line) => line.includes(boom)).length;
      if (n !== 1) wrong.push(`a hook that ${label} (${boom}) logged ${n} warning(s) over 3 messages, not 1`);
    }
    const rejected = await ask({ lean: { launchFor: () => Promise.reject(new Error("case-boom-C")), ready: async () => ({ ok: true }) } }, { appSessionId: "case-chat", onNode: false, model: OPUS });
    const syncThrow = await ask({ lean: { launchFor: () => { throw new Error("case-boom-D"); }, ready: async () => ({ ok: true }) } }, { appSessionId: "case-chat", onNode: false, model: OPUS });
    if (JSON.stringify(rejected) !== '{"on":false}' || JSON.stringify(syncThrow) !== '{"on":false}') wrong.push("a rejecting or synchronously throwing hook did not answer off");
  } finally {
    console.warn = realWarn;
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("no hook call for a bad id or a non-Opus/Fable model; a good answer is a rebuilt copy; every failing or wrong-shaped hook answers off with one warning per distinct cause");
});