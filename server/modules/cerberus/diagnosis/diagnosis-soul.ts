import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { DiagnosisAgentFailure } from './diagnosis-failure.js';

/**
 * Asclepius's soul over Cerberus's diagnoser (ruling 2, 2026-11-28): the system prompt opens with his charter, then one
 * line saying where he stands, then the diagnoser's own prompt. Read from disk at every diagnosis, so an edit of the
 * charter reaches the next diagnosis with no restart. The soul adds no tool: the launch keeps `tools: []`.
 *
 * Consumers: `diagnosisPromptOf` in `diagnosis-agent.ts` (so every prompt a probe prints is the one the agent is told).
 */

/** Where the charter lives unless `CERBERUS_SOUL_DIR` names another folder (a probe's scratch copy). */
const DEFAULT_SOUL_DIR = path.join(os.homedir(), '.claude', 'charters', 'asclepius');

/** The line between the soul and the diagnoser's own prompt. */
export const DIAGNOSER_STANDING = "Here you are Cerberus's diagnoser: you read, you size, you propose. You change nothing.";

/** The system prompt of a diagnosis: the soul, where he stands, then `diagnoserPrompt`. */
export function withSoul(diagnoserPrompt: string): string {
  return [soulText(), DIAGNOSER_STANDING, diagnoserPrompt].join('\n\n');
}

/**
 * The body of the soul's `SKILL.md` (its frontmatter cut) and its `DOCTRINE.md` when the folder holds one. Throws a
 * `DiagnosisAgentFailure` saying why when the charter cannot be read or holds nothing: the diagnosis fails in words.
 */
export function soulText(): string {
  const folder = process.env.CERBERUS_SOUL_DIR || DEFAULT_SOUL_DIR;
  try {
    const skill = bodyOf(fs.readFileSync(path.join(folder, 'SKILL.md'), 'utf8'));
    if (skill === '') throw new Error(`${path.join(folder, 'SKILL.md')} holds nothing after its frontmatter`);
    const doctrine = doctrineOf(folder);
    return doctrine === null ? skill : `${skill}\n\n${doctrine}`;
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new DiagnosisAgentFailure('error', `Asclepius's soul could not be read: ${why.replace(/[.\s]+$/, '')}.`);
  }
}

/** The soul's DOCTRINE.md body, or null when the folder holds none. Any other fault rises. */
function doctrineOf(folder: string): string | null {
  try {
    return bodyOf(fs.readFileSync(path.join(folder, 'DOCTRINE.md'), 'utf8')) || null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** Everything after the frontmatter, cut exactly as the soul-shim generator cuts it (`generate_soul_agents.py`, `_body`). */
function bodyOf(text: string): string {
  if (text.startsWith('---')) {
    const end = text.indexOf('\n---', 3);
    if (end !== -1) return text.slice(end + 4).trim();
  }
  return text.trim();
}
