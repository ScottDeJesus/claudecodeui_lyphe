// protects: server/modules/providers/services/provider-runtime.service.ts, server/shared/types.ts, server/shared/lean-context-types.ts
// writes: none
//
// A Claude process keeps the context of the message that spawned it for its whole life, so the context's `lean` is one object that
// reads the registered hooks at CALL time: always present, inert until the lean-context module registers (launchFor -> { on: false },
// ready -> { ok: true }, so every chat launches exactly as today), and reaching whatever useChatLean registered last, even for a
// context built before the registration.
//
// The case captures the context providerRuntimeService.run hands a runtime (lib/code_mode_chat.mjs). Nothing reaches the service, a
// database or a CLI.

import { broken, held, runCase } from "../lib/case.mjs";
import { contextOf, openCodeModeGround } from "../lib/code_mode_chat.mjs";

type Hooks = {
  launchFor(input: Record<string, unknown>): Promise<unknown>;
  ready(input: Record<string, unknown>): Promise<unknown>;
};

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  await openCodeModeGround(t, "lean-hook");
  const { context, providerRuntimeService } = await contextOf();
  const lean = (context as { lean?: Hooks } | null)?.lean;
  if (!lean) return broken("the runtime context carries no lean");
  const wrong: string[] = [];

  const launchInput = { appSessionId: "case-chat", onNode: false };
  const inert = await lean.launchFor(launchInput);
  if (JSON.stringify(inert) !== '{"on":false}') wrong.push(`before any registration launchFor answered ${JSON.stringify(inert)}`);
  const inertReady = await lean.ready({ upstream: "https://api.anthropic.com" });
  if (JSON.stringify(inertReady) !== '{"ok":true}') wrong.push(`before any registration ready answered ${JSON.stringify(inertReady)}`);

  const register = (providerRuntimeService as { useChatLean?: (hooks: Hooks) => void }).useChatLean;
  if (typeof register !== "function") return broken(["providerRuntimeService has no useChatLean", ...wrong].join("; "));

  const calls: string[] = [];
  register.call(providerRuntimeService, {
    launchFor: async (input) => { calls.push(`launchFor:${JSON.stringify(input)}`); return { on: true, serviceUrl: "http://127.0.0.1:1", dropThinking: false }; },
    ready: async (input) => { calls.push(`ready:${JSON.stringify(input)}`); return { ok: false, line: "the stub's line" }; },
  });
  const answered = await lean.launchFor(launchInput);
  const readyAnswer = await lean.ready({ upstream: "https://x.example" });
  if (JSON.stringify(answered) !== '{"on":true,"serviceUrl":"http://127.0.0.1:1","dropThinking":false}') wrong.push(`a context built before useChatLean got launchFor ${JSON.stringify(answered)}`);
  if (JSON.stringify(readyAnswer) !== '{"ok":false,"line":"the stub\'s line"}') wrong.push(`a context built before useChatLean got ready ${JSON.stringify(readyAnswer)}`);
  if (calls.length !== 2 || !calls[0].includes('"appSessionId":"case-chat"') || !calls[1].includes('"upstream":"https://x.example"')) wrong.push(`the registered hooks saw ${JSON.stringify(calls)}`);

  // Put the inert pair back so nothing a later case in this process reads is left registered.
  register.call(providerRuntimeService, { launchFor: async () => ({ on: false }), ready: async () => ({ ok: true }) });

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("lean is always on the context, inert before registration, and a context built earlier reaches the hooks useChatLean registered later");
});