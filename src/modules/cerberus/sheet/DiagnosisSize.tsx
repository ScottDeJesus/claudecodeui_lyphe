import type { TFunction } from 'i18next';

import type { CerberusDiagnosisView } from '@/shared/cerberus-types';
import { Badge } from '@/shared/ui';

/**
 * The size Asclepius gave a finished diagnosis, above its proposal: the pill "Fixable", "Feature-size" or "No cause
 * found", and its why beneath. "No cause found" is drawn only for a diagnosis that was sized and found no cause
 * (`sized`, `sizing` null). One never sized (made before sizes) and one still running or failed draw nothing: no size
 * is claimed that the diagnosis never gave.
 */
export function DiagnosisSize({ diagnosis, t }: { diagnosis: CerberusDiagnosisView; t: TFunction }) {
  if (diagnosis.status !== 'done') return null;
  const { sizing } = diagnosis;
  if (!diagnosis.sized) return null;
  if (sizing === null) {
    return <Badge className="self-start">{t('cerberus.diagnosis.size_none')}</Badge>;
  }
  return (
    <div className="flex flex-col items-start gap-1">
      <Badge>{t(sizing.size === 'feature' ? 'cerberus.diagnosis.size_feature' : 'cerberus.diagnosis.size_fixable')}</Badge>
      <p className="text-sm [text-wrap:pretty] [overflow-wrap:anywhere] text-muted-foreground">{sizing.why}</p>
    </div>
  );
}
