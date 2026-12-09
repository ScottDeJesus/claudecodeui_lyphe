import { useEffect, useState } from 'react';

import type { ComparePdf } from '@/modules/proving-views/bulletin-compare/BulletinPdf';
import { api } from '@/shared/api';
import type { AffectedAreasTrouble } from '@/shared/types';
import { troubleOfFailure, troubleOfResponse } from '@/shared/utils';

/** Whether this browser draws a PDF inside a page; read once, as it cannot change while the page stands. */
const PDF_IN_PAGE = typeof navigator !== 'undefined' && navigator.pdfViewerEnabled === true;

/** The newest answer and the bulletin it answers: kept with its bulletin so a new pick shows nothing of the old PDF. */
type PdfSettled = { bulletinId: string; url: string | null; trouble: AffectedAreasTrouble | null };

/**
 * The picked bulletin's PDF, read ONCE per picked bulletin as a blob and held as an object URL until another bulletin is
 * picked (or the view goes), when the URL is revoked. Read again only by `retry` (Try again): never on a timer, never on
 * Refresh, never per opened rule; the frame jumps to a rule's page by the URL's `#page=N`, over the same blob.
 *
 * Bytes, not JSON, so not `useLaneRead`: a failure is read into the same trouble words through `troubleOfResponse` /
 * `troubleOfFailure`.
 *
 * Used by the proving-views module's `BulletinCompareView`.
 */
export function useBulletinPdf(bulletinId: string | null): { pdf: ComparePdf; retry: () => void } {
  // The newest answer, with the bulletin it answers.
  const [settled, setSettled] = useState<PdfSettled | null>(null);
  // How many times Try again was pressed; the effect reads again when it moves.
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (bulletinId === null) return undefined;
    // A pick that changed, or a view that went, must not receive the PDF of the read it left behind.
    let current = true;
    let madeUrl: string | null = null;
    void (async () => {
      try {
        const response = await api.provingViews.bulletinCompare.pdf(bulletinId);
        if (!current) return;
        if (!response.ok) {
          const trouble = await troubleOfResponse(response);
          if (current) setSettled({ bulletinId, url: null, trouble });
          return;
        }
        const bytes = await response.blob();
        if (!current) return;
        madeUrl = URL.createObjectURL(bytes);
        setSettled({ bulletinId, url: madeUrl, trouble: null });
      } catch (failure) {
        if (current) setSettled({ bulletinId, url: null, trouble: troubleOfFailure(failure) });
      }
    })();
    return () => {
      current = false;
      if (madeUrl !== null) URL.revokeObjectURL(madeUrl);
    };
  }, [bulletinId, round]);

  const mine = settled !== null && settled.bulletinId === bulletinId ? settled : null;
  return {
    pdf: { url: mine?.url ?? null, trouble: mine?.trouble ?? null, inPage: PDF_IN_PAGE },
    retry: () => {
      // Clears the trouble so the waiting ring stands while the new read is out, and a second failure mounts the banner afresh.
      setSettled((previous) => (previous !== null && previous.bulletinId === bulletinId ? { ...previous, trouble: null } : previous));
      setRound((asked) => asked + 1);
    },
  };
}
