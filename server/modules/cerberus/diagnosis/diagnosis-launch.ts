import type { Options } from '@anthropic-ai/claude-agent-sdk';

import { resolveLaunchRow } from '@/modules/agent-launch/index.js';
import { AppError } from '@/shared/utils.js';

/**
 * What a diagnosis launches at: the launch table's `[diagnoser]` row, the one home of its model and effort (ruling 5,
 * 2026-11-28: the operator sets both in Settings → Agents → Edit Agent Chains). No second default lives in the API: a table
 * that does not answer refuses the diagnosis in its own words rather than guessing a model.
 *
 * Consumers: `startDiagnosis` (the row's `model` and the run's are one answer), and `runDiagnosisAgent` (`effortLaunch`).
 */

/** The launch table's row for Cerberus's diagnoser. */
const DIAGNOSER_ROW = 'diagnoser';

export type DiagnosisLaunch = { model: string; effort: string | null };

type SdkSettings = Exclude<NonNullable<Options['settings']>, string>;
type SettingsEffort = NonNullable<SdkSettings['effortLevel']>;
type LaunchEffort = NonNullable<Options['effort']>;

/** The efforts the CLI's `effortLevel` setting takes. The table's fifth word, `max`, is never written to settings. */
const SETTINGS_EFFORTS: readonly SettingsEffort[] = ['low', 'medium', 'high', 'xhigh'];

/** The effort no setting holds; it rides the launch's own `effort` option. */
const MAX_EFFORT: LaunchEffort = 'max';

/**
 * The requested model alone when the caller named one (a proof on Haiku carries no effort), else the row's two words.
 * Rejects with a 503 `CERBERUS_DIAG_NO_LAUNCH` saying "The launch table did not answer: <why>".
 */
export async function diagnosisLaunch(requestedModel?: string | null): Promise<DiagnosisLaunch> {
  if (requestedModel) return { model: requestedModel, effort: null };
  const answer = await resolveLaunchRow(DIAGNOSER_ROW);
  if (!answer.ok) {
    throw new AppError(`The launch table did not answer: ${answer.message}`, {
      code: 'CERBERUS_DIAG_NO_LAUNCH',
      statusCode: 503,
    });
  }
  return answer.value;
}

/**
 * An effort as the launch carries it: `settings.effortLevel` for the four words the setting takes (beside
 * `autoMemoryEnabled`), the launch's `effort` option for `max`, nothing for no effort or a word the CLI does not take.
 */
export function effortLaunch(effort: string | null): { settings: Pick<SdkSettings, 'effortLevel'>; option: Pick<Options, 'effort'> } {
  if (effort === null) return { settings: {}, option: {} };
  if (effort === MAX_EFFORT) return { settings: {}, option: { effort: MAX_EFFORT } };
  const level = SETTINGS_EFFORTS.find((known) => known === effort);
  if (level === undefined) {
    console.warn(`[Cerberus] the diagnoser's effort "${effort}" is not one the CLI takes; the diagnosis runs at its model's own effort`);
    return { settings: {}, option: {} };
  }
  return { settings: { effortLevel: level }, option: {} };
}
