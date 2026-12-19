import type { Tone } from '@/shared/types';

/** Which way a figure moved against what it is compared to: lower is a saving, higher an extra cost, the same is even. */
type ChangeMark = 'saving' | 'extra' | 'even';

const MINUS_SIGN = '−';
const TENTHS = 10;
/** A model id as the transcripts name it (`claude-opus-5-5`, `claude-fable-5-1-20261101`): its family and version. */
const MODEL_ID = /^(?:claude-)?([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/;
const ONE_MILLION = /\[1m\]$/i;

/**
 * Used by the Usage-saving mode and Lean context charts: a signed percentage as a chart row's change. It is rounded to one
 * decimal and signed (− a saving, + an extra cost), put in the caller's words (`say`, handed null when there is no change), toned
 * a saving the better way, and marked. Null in, null out: nothing to compare.
 */
export function changeOf(percent: number | null, say: (signed: string | null) => string): { words: string; tone: Tone; mark: ChangeMark } | null {
  if (percent === null) return null;
  const tenths = Math.round(percent * TENTHS) / TENTHS;
  if (tenths === 0) return { words: say(null), tone: 'neutral', mark: 'even' };
  const size = Math.abs(tenths).toFixed(1).replace(/\.0$/, '');
  return tenths < 0 ? { words: say(`${MINUS_SIGN}${size}%`), tone: 'positive', mark: 'saving' } : { words: say(`+${size}%`), tone: 'warn', mark: 'extra' };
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
