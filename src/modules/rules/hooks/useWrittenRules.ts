import { useCallback } from 'react';

import { rulesAnswer, useRulesRead } from '@/modules/rules/hooks/useRulesRead';
import { api } from '@/shared/api';
import { useServerFrame } from '@/shared/hooks/useServerFrame';
import type { WrittenRuleSource } from '@/shared/rules-types';

/** A removal on any screen sends rules_changed; an approved memory entry lands on the same shelves and sends memory_changed. */
const WRITTEN_FRAMES = ['rules_changed', 'memory_changed'] as const;

async function readSources(): Promise<WrittenRuleSource[]> {
  return (await rulesAnswer<{ sources: WrittenRuleSource[] }>(await api.rules.written())).sources;
}

/**
 * The Written face's data: the three shelves, read on mount and again when the server says a shelf changed.
 *
 * takeSource draws a removal's own answer (the DELETE returns the shelf as it now stands), so a Remove needs no second read.
 */
export function useWrittenRules(): {
  sources: WrittenRuleSource[] | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  takeSource: (source: WrittenRuleSource) => void;
} {
  const { value: sources, setValue, loading, error, reload } = useRulesRead(readSources);

  useServerFrame(WRITTEN_FRAMES, () => {
    void reload();
  });

  const takeSource = useCallback(
    (source: WrittenRuleSource) => setValue((held) => (held ?? []).map((kept) => (kept.id === source.id ? source : kept))),
    [setValue],
  );

  return { sources, loading, error, reload, takeSource };
}
