import fs from 'node:fs';
import path from 'node:path';

import type { McpStdioServerConfig, SdkMcpToolDefinition } from '@anthropic-ai/claude-agent-sdk';

import { diagnosisCodeModeLaunch } from '@/modules/settings/index.js';

import { serveDiagnosisTools } from './diagnosis-mcp.js';

/**
 * A diagnosis in Code Mode, when the house's `diagnoser` kind is on (ruling 5, 2026-11-28): its seven tools served on the
 * loopback route of `diagnosis-mcp.ts`, that servers map handed to the house, and the house's `cm` stanza, prompt and
 * env answered back. The `cm` search's one root is the diagnosis's own empty scratch folder, and its script has no
 * helper: it reaches the seven tools and nothing else. Off, Haiku, not ready, or any fault answers null, and the launch is
 * today's, unchanged (INV-78).
 *
 * Consumer: `runDiagnosisAgent`.
 */

/** The two tools a Code Mode launch holds, and the only names its init message may list. */
export const CODE_MODE_TOOL_NAMES: readonly string[] = ['mcp__cm__search', 'mcp__cm__execute'];

/** Under the diagnosis's working directory: one empty folder per diagnosis, the `cm` search's root. */
const SEARCH_ROOTS_FOLDER = 'code-mode';

export type DiagnosisCodeMode = {
  mcpServers: { cm: McpStdioServerConfig };
  allowedTools: string[];
  prompt: string;
  env: Record<string, string>;
  /** Stops serving the seven tools and removes the empty search root. Called once the run ends. */
  close: () => void;
};

export async function diagnosisCodeMode(input: {
  diagnosisId: string;
  model: string;
  tools: Array<SdkMcpToolDefinition<any>>;
  workingDirectory: string;
}): Promise<DiagnosisCodeMode | null> {
  const searchRoot = path.join(input.workingDirectory, SEARCH_ROOTS_FOLDER, input.diagnosisId);
  const serving = serveDiagnosisTools(input.diagnosisId, input.tools);
  const close = (): void => {
    serving.close();
    removeEmptyFolder(searchRoot);
  };
  try {
    fs.mkdirSync(searchRoot, { recursive: true });
  } catch (error) {
    console.error(`[Cerberus] diagnosis ${input.diagnosisId} launches without Code Mode: its search root could not be made: ${describe(error)}`);
    close();
    return null;
  }
  const launch = await diagnosisCodeModeLaunch({ diagnosisId: input.diagnosisId, cwd: searchRoot, model: input.model, servers: serving.servers });
  if (!launch.on) {
    close();
    return null;
  }
  const server = stdioServerOf(launch.server);
  if (server === null) {
    console.error(`[Cerberus] diagnosis ${input.diagnosisId} launches without Code Mode: the house's cm server is not a command to run`);
    close();
    return null;
  }
  return { mcpServers: { cm: server }, allowedTools: [...CODE_MODE_TOOL_NAMES], prompt: launch.prompt, env: launch.env, close };
}

/** The house's `cm` stanza read at the edge: a command, its string args and string env; null for anything else. */
function stdioServerOf(server: unknown): McpStdioServerConfig | null {
  if (typeof server !== 'object' || server === null || Array.isArray(server)) return null;
  const { type, command, args, env } = server as Record<string, unknown>;
  if (type !== undefined && type !== 'stdio') return null;
  if (typeof command !== 'string' || command === '') return null;
  if (args !== undefined && !isStringArray(args)) return null;
  if (env !== undefined && !isStringRecord(env)) return null;
  return { type: 'stdio', command, ...(args === undefined ? {} : { args }), ...(env === undefined ? {} : { env }) };
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && Object.values(value).every((item) => typeof item === 'string');
}

/** `rmdir`, never a recursive remove: a folder that is gone or not empty is left as it is. */
function removeEmptyFolder(folder: string): void {
  try {
    fs.rmdirSync(folder);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT' && code !== 'ENOTEMPTY') console.error(`[Cerberus] the search root ${folder} could not be removed: ${describe(error)}`);
  }
}

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));
