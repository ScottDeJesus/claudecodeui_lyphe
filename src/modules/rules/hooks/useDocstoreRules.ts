import { rulesAnswer, useRulesRead } from '@/modules/rules/hooks/useRulesRead';
import { api } from '@/shared/api';
import { useServerFrame } from '@/shared/hooks/useServerFrame';
import type { DocstoreRule } from '@/shared/rules-types';

/** A retire on any screen sends rules_changed. */
const DOCSTORE_FRAMES = ['rules_changed'] as const;

async function readRows(): Promise<DocstoreRule[]> {
  return (await rulesAnswer<{ rows: DocstoreRule[] }>(await api.rules.docstore())).rows;
}

/** The DocStore face's data: the store's rule rows, read on mount and again on rules_changed. */
export function useDocstoreRules(): { rows: DocstoreRule[] | null; loading: boolean; error: string | null; reload: () => Promise<void> } {
  const { value: rows, loading, error, reload } = useRulesRead(readRows);

  useServerFrame(DOCSTORE_FRAMES, () => {
    void reload();
  });

  return { rows, loading, error, reload };
}
