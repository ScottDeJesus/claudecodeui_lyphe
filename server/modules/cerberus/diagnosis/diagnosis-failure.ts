// On its own so `diagnosis-soul.ts` can throw it without importing the agent, which imports the soul: the two closed a runtime
// import loop.
/**
 * Why a diagnosis agent ended without a submission, in the words the tab shows: `no_submission` (it
 * stopped talking without calling `submit_diagnosis`), `aborted` (the caller's signal fired — the silence
 * guard, a lost link, a shutdown),
 * `unexpected_tools` (the session held a tool it should not have) or `error` (the CLI or the API
 * failed). `message` is one sentence for a person.
 *
 * Consumers: the diagnosis service, which stores `message` as the failed diagnosis's `error`.
 */
export class DiagnosisAgentFailure extends Error {
  readonly reason: 'no_submission' | 'aborted' | 'unexpected_tools' | 'error';

  constructor(reason: DiagnosisAgentFailure['reason'], message: string) {
    super(message);
    this.name = 'DiagnosisAgentFailure';
    this.reason = reason;
  }
}
