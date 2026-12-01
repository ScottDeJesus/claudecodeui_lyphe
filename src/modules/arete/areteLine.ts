import type { TFunction } from 'i18next';
import { useContext, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import type { AreteLineName } from '@/shared/arete-types';
import { createStableContext } from '@/shared/context/stableContext';

/** The line the station is drawing. AreteStation names it; its rows, its sections and its sheet read it. */
export const AreteLineContext = createStableContext<AreteLineName>(import.meta.hot, 'AreteLine', 'arete');

const SHARED = 'arete.';

/**
 * A LINE'S WORDS: Arete's own (arete.*) on her Optimizations line. On another line, the key under that line's name
 * (housekeeping.*) where its face says something else, else Arete's. Callers keep writing the arete.* key.
 */
function wordsOf(t: TFunction, line: AreteLineName): TFunction {
  if (line === 'arete') return t;
  const said = (key: string | string[], options?: Record<string, unknown>) =>
    typeof key === 'string' && key.startsWith(SHARED) ? t([line + '.' + key.slice(SHARED.length), key], options ?? {}) : t(key, options ?? {});
  return said as unknown as TFunction;
}

/** useTranslation for a piece of the station: t in the line's words, and the line itself. */
export function useAreteWords() {
  const line = useContext(AreteLineContext);
  const { t, i18n } = useTranslation();
  const words = useMemo(() => wordsOf(t, line), [t, line]);
  return { t: words, i18n, line };
}
