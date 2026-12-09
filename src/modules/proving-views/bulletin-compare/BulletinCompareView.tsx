import { useState } from 'react';

import { CompareScreen } from '@/modules/proving-views/bulletin-compare/CompareScreen';
import { useBulletinPdf } from '@/modules/proving-views/hooks/useBulletinPdf';
import { api } from '@/shared/api';
import type { CompareCarrier, CompareRule } from '@/shared/bulletin-compare-types';
import { useLaneRead } from '@/shared/hooks/useLaneRead';

/** The one key the carriers are read under: the list has no parameter, so the key never changes and only Refresh reads again. */
const CARRIERS_KEY = 'bulletin-compare-carriers';

/** Module-level so the lane sees the same function on every render and reads once, not once a render. */
const fetchCarriers = () => api.provingViews.bulletinCompare.carriers();
const fetchRules = (bulletinId: string) => api.provingViews.bulletinCompare.rules(bulletinId);

/** The answers that stood when Refresh was pressed: while a lane still holds that very answer, with no trouble, its re-read is out. */
type RefreshedFrom = { carriers: CompareCarrier[] | null; rules: CompareRule[] | null };

/**
 * THE BULLETIN COMPARE VIEW, the first view of the Proving face: each rule the machine extracted from a carrier's SERVPRO
 * bulletin beside the page it came from, with the house's page check on it. READ-ONLY: no press here writes anything.
 *
 * The root is the view's data hub: its reads and its presses are wired here, and `CompareScreen` draws what it is handed.
 * IT READS ON FIRST SHOW AND ON A PRESS, never on a timer and never while hidden: the carriers on first show and on Refresh,
 * the rules when a carrier is picked, the PDF once per picked bulletin. Words are `cerberus.provingViews.bulletinCompare.*`;
 * endpoints are `api.provingViews.bulletinCompare`; wire shapes `@/shared/bulletin-compare-types`.
 *
 * Loaded lazily by its row of `PROVING_VIEWS`.
 */
export function BulletinCompareView() {
  const carriers = useLaneRead<CompareCarrier[]>(CARRIERS_KEY, fetchCarriers);
  // The picked bulletin, null until a carrier is picked. It keys the rules read, so a newer pick drops the older read
  // (Farmers' 230 rules take seconds), and the PDF.
  const [bulletinId, setBulletinId] = useState<string | null>(null);
  const rules = useLaneRead<CompareRule[]>(bulletinId, fetchRules);
  // The opened rule; null opens the first, and each pick sets it back to null.
  const [openRuleId, setOpenRuleId] = useState<string | null>(null);
  // The answers that stood at the last Refresh. Not derivable from the lanes, which say nothing about a read in flight.
  const [refreshedFrom, setRefreshedFrom] = useState<RefreshedFrom | null>(null);
  const { pdf, retry: retryPdf } = useBulletinPdf(bulletinId);

  const carriersOut = carriers.trouble === null && (carriers.value === null || carriers.value === refreshedFrom?.carriers);
  const rulesOut = bulletinId !== null && rules.trouble === null && (rules.value === null || rules.value === refreshedFrom?.rules);

  function pick(id: string) {
    setBulletinId(id);
    setOpenRuleId(null);
  }

  function refresh() {
    setRefreshedFrom({ carriers: carriers.value, rules: rules.value });
    carriers.retry();
    if (bulletinId !== null) rules.retry();
  }

  return (
    <div className="px-[clamp(16px,4cqi,32px)] pt-5 pb-7">
      <CompareScreen
        carriers={carriers.value}
        carriersTrouble={carriers.trouble}
        bulletinId={bulletinId}
        rules={rules.value}
        rulesTrouble={rules.trouble}
        openRuleId={openRuleId}
        pdf={pdf}
        reading={carriersOut || rulesOut}
        onPick={pick}
        onOpenRule={setOpenRuleId}
        onRefresh={refresh}
        onRetryRules={rules.retry}
        onRetryPdf={retryPdf}
      />
    </div>
  );
}
