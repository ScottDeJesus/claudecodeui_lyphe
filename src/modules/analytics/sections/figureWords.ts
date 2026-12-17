import type { Tone } from '@/shared/types';

/** Which way a figure moved against what it is compared to: lower is a saving, higher an extra cost, the same is even. */
export type ChangeMark = 'saving' | 'extra' | 'even';

const MINUS_SIGN = '−';
const TENTHS = 10;
/** A model id as the transcripts name it (`claude-opus-5-5`, `claude-fable-5-1-20261101`): its family and version. */
const MODEL_ID = /^(?:claude-)?([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/;
const ONE_MILLION = /\[1m\]$/i;

/**
 * Used by ChangeReadout: a signed percentage to one decimal, its mark, and its tone (a saving the better way). `signed` is null for
 * no change, which has no sign to show.
 */
export function signedChange(percent: number): { mark: ChangeMark; tone: Tone; signed: string | null } {
  const tenths = Math.round(percent * TENTHS) / TENTHS;
  if (tenths === 0) return { mark: 'even', tone: 'neutral', signed: null };
  const size = Math.abs(tenths).toFixed(1).replace(/\.0$/, '');
  return tenths < 0 ? { mark: 'saving', tone: 'positive', signed: `${MINUS_SIGN}${size}%` } : { mark: 'extra', tone: 'warn', signed: `+${size}%` };
}

/**
 * Used by the Usage-saving mode and Lean context sections: a list-price figure in dollars. Under a dollar it keeps three decimals,
 * so two turns' costs ($0.042 against $0.037) stay apart; from a dollar up, the cent.
 */
export function usdWords(usd: number): string {
  return usd < 1 ? `$${usd.toFixed(3)}` : `$${usd.toFixed(2)}`;
}

/** Used by both sections: a model's name as a person says it (`claude-opus-5-5` is Opus 5.5, the word `opus` is Opus). */
export function modelWords(model: string): string {
  const longContext = ONE_MILLION.test(model);
  const bare = model.replace(ONE_MILLION, '');
  const found = MODEL_ID.exec(bare);
  const family = found ? found[1] : bare;
  const version = found ? [found[2], found[3]].filter((part) => part !== undefined).join('.') : '';
  const name = family.charAt(0).toUpperCase() + family.slice(1) + (version === '' ? '' : ` ${version}`);
  return longContext ? `${name} (1M)` : name;
}
