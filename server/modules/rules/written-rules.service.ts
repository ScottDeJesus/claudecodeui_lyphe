import { readShelf, removeFromShelf, SHELVES } from '@/modules/memory-intake/index.js';
import type { RuleSourceId, WrittenRuleSource } from '@/shared/rules-types.js';

import { parseUnits, withoutUnit } from './rule-units.js';

/**
 * The written rules: the three shelves, cut into rules by `rule-units.ts`. This lane opens no shelf
 * for writing; every removal goes through the memory lane's `removeFromShelf`, which takes lines
 * out and never puts one in.
 */

/** The order the screen lists the sources in; also every source the routes take and every shelf a hook link may name. */
export const RULE_SOURCE_IDS: readonly RuleSourceId[] = ['claude', 'rules', 'requirements'];

export type WrittenRemoval = { removed: true; source: WrittenRuleSource } | { removed: false; reason: 'changed' };

export function readWrittenRules(): WrittenRuleSource[] {
  return RULE_SOURCE_IDS.map(readWrittenSource);
}

/**
 * Remove one rule by the id the caller was shown. An id no unit carries now, or a shelf that is not
 * there, answers `changed`: the shelf moved since it was read, and the caller reads it again.
 */
export function removeWrittenRule(source: RuleSourceId, id: string): WrittenRemoval {
  const { text } = readShelf(source);
  if (text === null) return { removed: false, reason: 'changed' };
  const unit = parseUnits(text, SHELVES[source].anchor).find((candidate) => candidate.id === id);
  if (unit === undefined) return { removed: false, reason: 'changed' };
  const result = removeFromShelf(source, text, withoutUnit(text, unit));
  if (!result.removed) return result;
  return { removed: true, source: readWrittenSource(source) };
}

function readWrittenSource(source: RuleSourceId): WrittenRuleSource {
  const shelf = readShelf(source);
  const rules = parseUnits(shelf.text ?? '', SHELVES[source].anchor).map((unit) => ({
    id: unit.id,
    title: unit.title,
    text: unit.text,
    lines: unit.endLine - unit.startLine + 1,
  }));
  return { id: source, path: shelf.path, missing: shelf.text === null, rules };
}
