// protects: server/modules/providers/list/claude/chat-process.ts
// writes: none
//
// Lean context is a launch argument: the process's API traffic goes through the service from its first request, so a message
// whose Lean word (or Drop thinking word) differs from the live process's is a RESPAWN, named in words: `Lean context was
// turned on`, `Lean context was turned off`, `Lean context: Drop thinking changed`. The comparison stands after the account
// check and before the unknown-profile branch and the MCP map. A profile recorded before the fields existed reads off, and a
// chat that is not Lean plans as it did.
//
// Pure: launchProfileOf and planLiveChanges on plain options.

import { broken, held, runCase } from "../lib/case.mjs";

const CHAT_PROCESS = "../../server/modules/providers/list/claude/chat-process.ts";

runCase(async () => {
  let launchProfileOf: any;
  let planLiveChanges: any;
  try {
    ({ launchProfileOf, planLiveChanges } = await import(CHAT_PROCESS));
  } catch (error) {
    return broken(`chat-process.ts will not load: ${String((error as Error)?.message ?? error).split("\n")[0]}`);
  }
  const options = { cwd: "/tmp/case-chat", mcpServers: { mine: { command: "my-server", args: [] } }, permissionMode: "default", model: "opus", allowedTools: ["Read"], disallowedTools: [] };
  const turn = { resumeFromScratch: false };
  const wrong: string[] = [];
  const plan = (live: any, next: any) => planLiveChanges(live, next, turn);

  const off = launchProfileOf(options, false, false, null, "", null, null, false);
  if (off.lean !== false || off.leanDropThinking !== false) wrong.push(`a profile made with no Lean argument recorded lean ${JSON.stringify(off.lean)} / drop ${JSON.stringify(off.leanDropThinking)}`);
  const recorded = launchProfileOf(options, false, false, null, "", null, null, false, { on: true, serviceUrl: "http://127.0.0.1:18470", dropThinking: true });
  if (recorded.lean !== true || recorded.leanDropThinking !== true) wrong.push(`a profile made with an on launch recorded lean ${JSON.stringify(recorded.lean)} / drop ${JSON.stringify(recorded.leanDropThinking)}`);
  const recordedOff = launchProfileOf(options, false, false, null, "", null, null, false, { on: false });
  if (recordedOff.lean !== false || recordedOff.leanDropThinking !== false) wrong.push("a profile made with an off launch did not record off");

  const on = { ...off, lean: true, leanDropThinking: false };
  const onDrop = { ...off, lean: true, leanDropThinking: true };
  const expectReason = (label: string, live: any, next: any, reason: string | null) => {
    const got = plan(live, next).respawn;
    if (got !== reason) wrong.push(`${label}: respawn ${JSON.stringify(got)}, wanted ${JSON.stringify(reason)}`);
  };
  expectReason("off -> on", off, on, "Lean context was turned on");
  expectReason("on -> off", on, off, "Lean context was turned off");
  expectReason("on -> on with Drop thinking", on, onDrop, "Lean context: Drop thinking changed");
  expectReason("on with Drop thinking -> on", onDrop, on, "Lean context: Drop thinking changed");
  expectReason("on -> on", on, { ...on }, null);
  expectReason("off -> off", off, { ...off }, null);

  // A profile recorded before the fields existed reads off.
  const { lean: _l, leanDropThinking: _d, ...oldShape } = off as any;
  expectReason("old shape -> off", oldShape, off, null);
  expectReason("old shape -> on", oldShape, on, "Lean context was turned on");
  expectReason("on -> old-shape next", on, oldShape, "Lean context was turned off");

  // Order: before the unknown-profile branch and the MCP map, after the account check.
  expectReason("a re-adopted (unknown) process, message Lean on", { ...off, unknown: true }, on, "Lean context was turned on");
  const unknownSame = plan({ ...off, unknown: true }, { ...off });
  if (unknownSame.respawn !== null || !unknownSame.changes) wrong.push("a re-adopted process recorded off, message off, was not adopted by applying every live setter");
  expectReason("Lean flip together with a changed MCP map", off, { ...on, mcpServers: JSON.stringify({ other: 1 }) }, "Lean context was turned on");
  const accountFirst = plan({ ...off, account: "aaa", accountSlug: "one" }, { ...on, account: "bbb", accountSlug: "two" }).respawn;
  if (!accountFirst || /Lean context/.test(accountFirst)) wrong.push(`an account change together with a Lean flip respawned for ${JSON.stringify(accountFirst)}, not for the account`);

  // A chat that is not Lean plans as today.
  const mcpChanged = plan(off, { ...off, mcpServers: JSON.stringify({ other: 1 }) }).respawn;
  if (mcpChanged !== "the MCP server configuration changed") wrong.push(`an off chat whose MCP map changed planned ${JSON.stringify(mcpChanged)}`);

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("a flip of Lean or Drop thinking respawns with its own words, old profiles read off, the comparison sits after the account check and before the unknown branch and the MCP map, and an off chat plans as today");
});