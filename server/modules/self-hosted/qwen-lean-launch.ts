// What a Qwen4 chat's CLI carries into its first request. Consumer: the Claude runtime's `resolveSdkOptions`
// (`providers/list/claude/claude-runtime.provider.js`), for a launch on the Qwen row only.

/**
 * The built-in tools of a Qwen chat (operator, 2026-12-16: "not going to use agents, it's not smart enough for
 * orchestration"). `Skill` is here only so `QWEN_LEAN_SKILLS` can be run; the CLI hides the tool from a chat whose
 * skill list is empty.
 */
export const QWEN_LEAN_TOOLS = ['Bash', 'Read', 'Edit', 'Write', 'Skill'] as const;

/** The only skills a Qwen chat is shown: the two that reach the house's memory (commands `remember.md` and `recall.md`). */
export const QWEN_LEAN_SKILLS = ['remember', 'recall'] as const;

/** The SDK launch options this module sets; the runtime's options object carries many more. */
export interface QwenLeanOptionsShape {
  tools?: readonly string[] | { type: 'preset'; preset: 'claude_code' };
  skills?: readonly string[] | 'all';
  mcpServers?: Record<string, unknown>;
  strictMcpConfig?: boolean;
  extraArgs?: Record<string, string | null>;
}

/**
 * Puts the lean launch on a Qwen chat's SDK options. The MCP map is emptied, and strict so that no server named in a
 * settings file loads beside it: the docstore's server alone costs about 12,700 tokens, so a Qwen chat reaches the
 * docstore through its CLI in Bash. What the launch itself adds afterwards (`lean`, `cm`) goes on top of this.
 * Applied before Code Mode's choice, which replaces the tool list and the map with its own.
 */
export function applyQwenLeanLaunch(sdkOptions: QwenLeanOptionsShape): void {
  sdkOptions.tools = [...QWEN_LEAN_TOOLS];
  sdkOptions.skills = [...QWEN_LEAN_SKILLS];
  sdkOptions.mcpServers = {};
  sdkOptions.strictMcpConfig = true;
}

/**
 * Narrows a Qwen chat that Code Mode launched. Code Mode names every built-in a Claude chat keeps beside its `cm` server
 * (Agent, the plan and task tools, WebFetch, WebSearch, Skill, AskUserQuestion; Bash, Read, Edit and Write are left out because
 * a script makes the edits), so the list is cut to what the lean launch allows: Bash, Read, Edit and Write are not put back
 * beside `cm`, and without the Agent tool the souls' roster Code Mode hands the CLI (`--agents`) has nothing to serve.
 * `cm` and its two tools are untouched. Applied after Code Mode's choice.
 */
export function narrowQwenCodeModeLaunch(sdkOptions: QwenLeanOptionsShape): void {
  if (Array.isArray(sdkOptions.tools)) {
    sdkOptions.tools = sdkOptions.tools.filter((tool) => (QWEN_LEAN_TOOLS as readonly string[]).includes(tool));
  }
  if (sdkOptions.extraArgs !== undefined) {
    const { agents: _souls, ...rest } = sdkOptions.extraArgs;
    sdkOptions.extraArgs = rest;
  }
}
