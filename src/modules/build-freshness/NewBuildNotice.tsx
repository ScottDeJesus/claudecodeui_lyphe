import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useServedBuildIsNewer } from '@/modules/build-freshness/hooks/useServedBuildIsNewer';
import { Banner, Button } from '@/shared/ui';

/** What the one press does: load the build the server now serves. */
function reloadPage() {
  window.location.reload();
}

/**
 * "A new version is ready" with Reload, once the production client serves a build newer than the page.
 * Mounted once by App beside the toast stack, so it shows over every screen. It sits at the top edge at
 * a desk and under the header on a phone (clear of its Home and Menu), away from the message box,
 * takes no focus and never reloads by itself, so typed text is never lost. Its close sets it aside so
 * what lies under it can be reached; it comes back the next time the tab is shown or the window
 * focused, so it stays until he reloads.
 * The live region is always in the document, so the notice is announced when it appears inside it.
 */
export function NewBuildNotice() {
  const { t } = useTranslation();
  const isNewer = useServedBuildIsNewer();
  const isSetAside = useSetAsideUntilNextVisit();

  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-10001 flex justify-center px-3 pt-[calc(4rem+env(safe-area-inset-top))] md:pt-[max(0.5rem,env(safe-area-inset-top))]"
      role="status"
      aria-live="polite"
      data-new-build-notice=""
    >
      {isNewer && !isSetAside.value && (
        <div className="pointer-events-auto w-full max-w-md">
          <Banner
            tone="info"
            onClose={isSetAside.setAside}
            action={(
              <Button variant="tonal" size="sm" className="h-8 flex-none px-2.5 text-xs finger:h-11" onClick={reloadPage}>
                {t('buildFreshness.reload')}
              </Button>
            )}
          >
            <p className="text-sm font-medium">{t('buildFreshness.ready')}</p>
          </Banner>
        </div>
      )}
    </div>
  );
}

/** Set aside by the close, and back once the tab is shown again or the window regains focus. */
function useSetAsideUntilNextVisit() {
  const [value, setValue] = useState(false);

  useEffect(() => {
    if (!value) return undefined;
    const bringBack = () => {
      if (document.visibilityState === 'visible') setValue(false);
    };
    document.addEventListener('visibilitychange', bringBack);
    window.addEventListener('focus', bringBack);
    return () => {
      document.removeEventListener('visibilitychange', bringBack);
      window.removeEventListener('focus', bringBack);
    };
  }, [value]);

  return { value, setAside: () => setValue(true) };
}
