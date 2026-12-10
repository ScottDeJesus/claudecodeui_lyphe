import { ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ProvingTrouble } from '@/modules/proving-views/ProvingTrouble';
import type { AffectedAreasTrouble } from '@/shared/types';
import { buttonVariants, Spinner } from '@/shared/ui';
import { cn } from '@/shared/utils';

const W = 'cerberus.provingViews.bulletinCompare.';

export type ComparePdf = {
  /** The picked bulletin's PDF as an object URL, kept until another bulletin is picked; null while it loads and when it failed. */
  url: string | null;
  trouble: AffectedAreasTrouble | null;
  /** Whether this browser draws a PDF inside a page; where it does not, the link alone opens it. */
  inPage: boolean;
};

type BulletinPdfProps = {
  /** The opened rule: the frame is made anew for each, so the viewer jumps to its page even inside the same PDF. */
  ruleId: string;
  /** The page the PDF opens at. */
  page: number;
  pdf: ComparePdf;
  onRetry: () => void;
};

/**
 * The frame's place, held from the first moment so the page does not jump when the PDF lands. Held only where a frame
 * will come: a browser with no viewer waits on a small ring, the height of the sentence that follows it.
 */
const FRAME = 'h-[640px] w-full rounded-md border border-border max-md:h-[70dvh]';

/**
 * THE ORIGINAL BULLETIN at the opened rule's page: "Original bulletin · page 3", a link that opens the same PDF at that
 * page in a new tab (in every browser), and the PDF itself inside the page where the browser can draw one. A phone's
 * browser usually cannot, and says so in a sentence that points at the link.
 *
 * States: the PDF loading (the frame's place, with a waiting ring), failed or not on file (the banner, Try again), shown
 * in the page, and a browser with no viewer.
 *
 * Used by the proving-views module's `SourceSide`.
 */
export function BulletinPdf({ ruleId, page, pdf, onRetry }: BulletinPdfProps) {
  const { t } = useTranslation();
  const href = pdf.url === null ? null : pdf.url + '#page=' + page;
  let body;
  if (pdf.trouble !== null) body = <ProvingTrouble trouble={pdf.trouble} subject="pdf" onRetry={onRetry} />;
  else if (href === null) {
    body = (
      <div className={cn('flex items-center justify-center', pdf.inPage ? FRAME : 'py-3')}>
        <Spinner size={pdf.inPage ? undefined : 24} label={t(W + 'pdf.loading')} />
      </div>
    );
  } else if (pdf.inPage) body = <iframe key={ruleId} title={t(W + 'pdf.frame', { page })} src={href} className={FRAME} />;
  else body = <p className="text-[13px] text-muted-foreground">{t(W + 'pdf.noViewer', { page })}</p>;

  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h4 className="text-[13.5px] font-medium text-foreground">{t(W + 'pdf.title', { page })}</h4>
        {href !== null && (
          <a href={href} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-8 flex-none finger:h-11')}>
            <ExternalLink aria-hidden="true" />
            {t(W + 'pdf.open')}
          </a>
        )}
      </div>
      {body}
    </div>
  );
}
