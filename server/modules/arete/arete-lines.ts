/**
 * Arete's lines as this relay serves them, named as the house's `hooks/dispatcher/arete_lines.py` names them (ALL). Each
 * line is one binding of the one module (`createAreteModule(storeWatch, line)`): its mount `/api/<line>`, its store-watch
 * lane, its `<line>_state` frame and its `dispatcher <line>` verbs.
 */
export const ARETE_LINES = ['arete', 'housekeeping'] as const;
export type AreteLineName = (typeof ARETE_LINES)[number];

/**
 * What a run of the line works (`AreteLine.ground`): `list`, the expense list ranked when the run opens; `pass`, the file
 * sweep, whose map takes and leaves files (`include`, `exclude`) and whose run removes junk without a card, each removal brought back by one verb.
 */
type AreteLineGround = 'list' | 'pass';

type AreteLineRecord = { says: string; ground: AreteLineGround };

export const ARETE_LINE_RECORDS: Readonly<Record<AreteLineName, AreteLineRecord>> = {
  arete: { says: 'Arete', ground: 'list' },
  housekeeping: { says: 'Housekeeping', ground: 'pass' },
};

/** True for a line whose run is the file sweep: its settings take `include` and `exclude` and its removals are brought back by `restore`. */
export function sweepsFiles(line: AreteLineName): boolean {
  return ARETE_LINE_RECORDS[line].ground === 'pass';
}
