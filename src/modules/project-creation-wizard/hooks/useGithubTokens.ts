import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { fetchGithubTokenCredentials } from '@/modules/project-creation-wizard/utils/workspaceApi';
import type { GithubTokenCredential } from '@/shared/types';

type UseGithubTokensParams = {
  shouldLoad: boolean;
  selectedTokenId: string;
  onAutoSelectToken: (tokenId: string) => void;
};

export const useGithubTokens = ({
  shouldLoad,
  selectedTokenId,
  onAutoSelectToken,
}: UseGithubTokensParams) => {
  const [tokens, setTokens] = useState<GithubTokenCredential[]>([]);
  const [loading, setLoading] = useState(false);
  // True when the read of the stored tokens failed: an empty `tokens` then means "not read", not "none stored".
  const [loadFailed, setLoadFailed] = useState(false);
  // Counts the Try again presses; each one runs the read below once more.
  const [attempt, setAttempt] = useState(0);
  const hasLoadedRef = useRef(false);

  useEffect(() => {
    if (!shouldLoad || hasLoadedRef.current) {
      return;
    }

    let isDisposed = false;

    const loadTokens = async () => {
      setLoading(true);
      setLoadFailed(false);

      try {
        const activeTokens = await fetchGithubTokenCredentials();
        if (isDisposed) {
          return;
        }

        setTokens(activeTokens);
        hasLoadedRef.current = true;

        if (activeTokens.length > 0 && !selectedTokenId) {
          onAutoSelectToken(String(activeTokens[0].id));
        }
      } catch {
        // The server's own text is not kept: the card says in its own words that the read failed.
        if (!isDisposed) {
          setLoadFailed(true);
        }
      } finally {
        if (!isDisposed) {
          setLoading(false);
        }
      }
    };

    loadTokens();

    return () => {
      isDisposed = true;
    };
  }, [attempt, onAutoSelectToken, selectedTokenId, shouldLoad]);

  const retryLoad = useCallback(() => setAttempt((count) => count + 1), []);

  const selectedTokenName = useMemo(
    () => tokens.find((token) => String(token.id) === selectedTokenId)?.credential_name || null,
    [selectedTokenId, tokens],
  );

  return {
    tokens,
    loading,
    loadFailed,
    retryLoad,
    selectedTokenName,
  };
};
