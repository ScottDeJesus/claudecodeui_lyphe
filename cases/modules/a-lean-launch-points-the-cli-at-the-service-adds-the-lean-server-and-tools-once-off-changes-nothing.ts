// protects: server/modules/providers/list/claude/claude-lean-seams.ts, server/shared/lean-context-types.ts
// writes: none
//
// applyLeanLaunch puts a Lean launch on the chat's options: the API goes through the service's per-chat route with the
// real upstream (the env's ANTHROPIC_BASE_URL as the runtime built it, else Anthropic's) and the drop-thinking word as custom
// header lines, the service's MCP server joins the map AS IT STANDS, both tools join allowedTools once, and
// _CLAUDE_CODE_ASSUME_FIRST_PARTY_BASE_URL is never set. An off launch changes nothing and answers null.
//
// Pure: plain options objects.

import { broken, held, runCase } from "../lib/case.mjs";

const SEAM = "../../server/modules/providers/list/claude/claude-lean-seams.ts";

runCase(async () => {
  let seam: any;
  try {
    seam = await import(SEAM);
  } catch (error) {
    return broken(`the Lean seam will not load: ${String((error as Error)?.message ?? error).split("\n")[0]}`);
  }
  const { applyLeanLaunch, LEAN_SERVER_NAME, LEAN_TOOLS } = seam;
  if (typeof applyLeanLaunch !== "function") return broken("claude-lean-seams.ts exports no applyLeanLaunch");
  const wrong: string[] = [];
  if (LEAN_SERVER_NAME !== "lean") wrong.push(`LEAN_SERVER_NAME is ${JSON.stringify(LEAN_SERVER_NAME)}`);
  if (JSON.stringify(LEAN_TOOLS) !== '["mcp__lean__fetch","mcp__lean__search"]') wrong.push(`LEAN_TOOLS is ${JSON.stringify(LEAN_TOOLS)}`);

  const SVC = "http://127.0.0.1:18470";
  const BASE = `${SVC}/c/case-chat`;

  // A chat on its own endpoint, with its own header line, its own MCP server and a tool already allowed.
  const a: any = {
    env: { ANTHROPIC_BASE_URL: "https://proxy.example/", ANTHROPIC_CUSTOM_HEADERS: "X-Mine: 1", PATH: "/usr/bin" },
    mcpServers: { mine: { command: "my-server", args: [] } },
    allowedTools: ["Read", "mcp__lean__fetch"],
  };
  const upstream = applyLeanLaunch(a, { on: true, serviceUrl: SVC, dropThinking: true }, "case-chat");
  if (upstream !== "https://proxy.example") wrong.push(`the upstream named was ${JSON.stringify(upstream)}, not the env's endpoint without its trailing slash`);
  if (a.env.ANTHROPIC_BASE_URL !== BASE) wrong.push(`ANTHROPIC_BASE_URL is ${JSON.stringify(a.env.ANTHROPIC_BASE_URL)}`);
  const lines = String(a.env.ANTHROPIC_CUSTOM_HEADERS).split("\n");
  if (JSON.stringify(lines) !== JSON.stringify(["X-Mine: 1", "X-Lean-Upstream: https://proxy.example", "X-Lean-Drop-Thinking: 1"])) wrong.push(`the header lines are ${JSON.stringify(lines)}`);
  if (a.env.CLAUDE_CODE_GATEWAY_HINT_HEADERS !== "1") wrong.push("CLAUDE_CODE_GATEWAY_HINT_HEADERS is not '1'");
  if (a.env.CLAUDE_CODE_ENABLE_FINE_GRAINED_TOOL_STREAMING !== "1") wrong.push("CLAUDE_CODE_ENABLE_FINE_GRAINED_TOOL_STREAMING is not '1'");
  if (a.env.PATH !== "/usr/bin") wrong.push("the env lost a variable it had");
  if ("_CLAUDE_CODE_ASSUME_FIRST_PARTY_BASE_URL" in a.env) wrong.push("_CLAUDE_CODE_ASSUME_FIRST_PARTY_BASE_URL was set");
  if (JSON.stringify(a.mcpServers) !== JSON.stringify({ mine: { command: "my-server", args: [] }, lean: { type: "http", url: `${BASE}/mcp` } })) wrong.push(`mcpServers is ${JSON.stringify(a.mcpServers)}`);
  const count = (tool: string) => a.allowedTools.filter((t: string) => t === tool).length;
  if (a.allowedTools[0] !== "Read" || count("mcp__lean__fetch") !== 1 || count("mcp__lean__search") !== 1 || a.allowedTools.length !== 3) wrong.push(`allowedTools is ${JSON.stringify(a.allowedTools)}`);

  // A chat with nothing of its own: Anthropic's endpoint, one header line without drop-thinking, no map before, no list before.
  const b: any = { env: {} };
  const bUp = applyLeanLaunch(b, { on: true, serviceUrl: SVC, dropThinking: false }, "case-chat");
  if (bUp !== "https://api.anthropic.com") wrong.push(`with no endpoint of its own the upstream named was ${JSON.stringify(bUp)}`);
  if (b.env.ANTHROPIC_CUSTOM_HEADERS !== "X-Lean-Upstream: https://api.anthropic.com") wrong.push(`the header lines are ${JSON.stringify(b.env.ANTHROPIC_CUSTOM_HEADERS)}`);
  if (JSON.stringify(b.mcpServers) !== JSON.stringify({ lean: { type: "http", url: `${BASE}/mcp` } })) wrong.push(`with no map before, mcpServers is ${JSON.stringify(b.mcpServers)}`);
  if (JSON.stringify(b.allowedTools) !== '["mcp__lean__fetch","mcp__lean__search"]') wrong.push(`with no list before, allowedTools is ${JSON.stringify(b.allowedTools)}`);

  // Off changes nothing.
  const c: any = { env: { ANTHROPIC_BASE_URL: "https://x", A: "1" }, mcpServers: { mine: { command: "m" } }, allowedTools: ["Read"] };
  const snapshot = JSON.stringify(c);
  const cUp = applyLeanLaunch(c, { on: false }, "case-chat");
  if (cUp !== null) wrong.push(`an off launch answered ${JSON.stringify(cUp)}, not null`);
  if (JSON.stringify(c) !== snapshot) wrong.push(`an off launch changed the options: ${JSON.stringify(c)}`);
  const d: any = {};
  if (applyLeanLaunch(d, { on: false, refusal: "line" }, "case-chat") !== null || JSON.stringify(d) !== "{}") wrong.push("an off launch with a refusal changed the options or answered an upstream");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("env route, header lines, mcpServers.lean beside the chat's own server and both tools once are set, the first-party assumption never is, and off changes nothing");
});