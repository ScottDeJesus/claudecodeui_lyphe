import { useEffect, useState } from 'react';

import { fetchServedPage, readAssetNames, readInlineScripts } from '@/modules/build-freshness/utils/buildIdentity';

/**
 * The hashed files this page was loaded with, read once as the entry evaluates: lazy stylesheets are
 * added to the head later and are not the page's identity. Null in the dev client, which hot-reloads.
 */
const LOADED_ASSET_NAMES = import.meta.env.DEV ? null : readAssetNames(document);

/**
 * The slow fallback for a page that stays visible and focused; every other check rides an event (the
 * tab shown, the window focused, the network back, the page restored). One small HTML read a minute,
 * only while the page is visible, so a phone in a pocket asks nothing. A push when `current` is
 * re-pointed would retire it; that needs a server-side watch and a live-bus frame of its own.
 */
const FALLBACK_CHECK_MS = 60_000;

/**
 * True once the server answers with a build other than the one this page runs: other hashed files than
 * the page loaded with, or other inline scripts than the first served read held (the live document's
 * inline scripts are not a trustworthy baseline). It stays true until the page reloads, and then stops asking.
 */
export function useServedBuildIsNewer(): boolean {
  const [isNewer, setIsNewer] = useState(false);

  useEffect(() => {
    if (LOADED_ASSET_NAMES === null || isNewer) return undefined;
    let isActive = true;
    let isChecking = false;
    let firstInlineScripts: string | null = null;

    const check = async () => {
      if (isChecking || document.visibilityState !== 'visible') return;
      isChecking = true;
      try {
        const served = await fetchServedPage();
        const servedAssetNames = served === null ? null : readAssetNames(served);
        if (!isActive || served === null || servedAssetNames === null) return;
        const inlineScripts = readInlineScripts(served);
        firstInlineScripts ??= inlineScripts;
        if (servedAssetNames !== LOADED_ASSET_NAMES || inlineScripts !== firstInlineScripts) setIsNewer(true);
      } catch (error) {
        // Offline, or the preview restarting: the next event or tick asks again. Anything else is a fault.
        if (!(error instanceof TypeError)) throw error;
      } finally {
        isChecking = false;
      }
    };
    const onSignal = () => {
      void check();
    };

    void check();
    document.addEventListener('visibilitychange', onSignal);
    window.addEventListener('focus', onSignal);
    window.addEventListener('online', onSignal);
    window.addEventListener('pageshow', onSignal);
    const fallback = window.setInterval(onSignal, FALLBACK_CHECK_MS);
    return () => {
      isActive = false;
      document.removeEventListener('visibilitychange', onSignal);
      window.removeEventListener('focus', onSignal);
      window.removeEventListener('online', onSignal);
      window.removeEventListener('pageshow', onSignal);
      window.clearInterval(fallback);
    };
  }, [isNewer]);

  return isNewer;
}
