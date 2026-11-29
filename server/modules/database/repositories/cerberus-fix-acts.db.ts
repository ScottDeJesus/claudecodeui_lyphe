import { getCerberusConnection } from '@/modules/database/cerberus-connection.js';

/**
 * `fix_acts`, as row-level statements — the fix pipeline's record of what it did about a red check's trouble
 * (`server/modules/cerberus/fix/`): one row per act and the answer it got, so the next plan of the same trouble
 * reads what the last one tried (a refused filing, an automation the auto-run rule did not run, a feature already
 * suggested), and the Fixes page lists what turned green lately.
 *
 * A trouble is a check and the moment its red began (`since`, center's clock); `at` is when the act was taken.
 * Rows are kept 90 days (`store-prune.service.ts`), then forgotten: a trouble that old is long over.
 *
 * Consumers: `server/modules/cerberus/fix/` and `store-prune.service.ts`. Reach it through
 * `@/modules/database/index.js`. Every statement runs on the caller's connection and opens no transaction of its own.
 */

/** What the pipeline did: started a diagnosis, ran an automation, filed a ticket, suggested a feature, cleared or closed a ticket, or put a card back in To Do. */
export type CerberusFixActKind = 'diagnose' | 'run' | 'file' | 'propose' | 'clear' | 'close' | 'requeue';

/** One `fix_acts` row, exactly as the table stores it. */
export type CerberusFixActRow = {
  id: number;
  node: string;
  check_key: string;
  /** When the trouble's red began, on center's clock. */
  since: number;
  /** When the act was taken, on center's clock. */
  at: number;
  act: CerberusFixActKind;
  /** The answer the act got, in its own words: the dispatcher's line, the run's, the diagnosis's id. */
  said: string;
};

const FIX_ACT_COLUMNS = 'id, node, check_key, since, at, act, said';

/** A time column takes epoch milliseconds only, as its sibling repositories insist. */
function assertEpochMs(what: string, value: number): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${what} must be a whole number of epoch milliseconds, got ${JSON.stringify(value)}.`);
  }
}

export const cerberusFixActsDb = {
  /** Records one act and its answer; answers the new row's id. */
  insert(row: Omit<CerberusFixActRow, 'id'>): number {
    assertEpochMs('since', row.since);
    assertEpochMs('at', row.at);
    const result = getCerberusConnection()
      .prepare('INSERT INTO fix_acts (node, check_key, since, at, act, said) VALUES (?, ?, ?, ?, ?, ?)')
      .run(row.node, row.check_key, row.since, row.at, row.act, row.said);
    return Number(result.lastInsertRowid);
  },

  /** The acts taken on a check's trouble that began at or after `since`, newest first. */
  forTrouble(node: string, key: string, since: number): CerberusFixActRow[] {
    assertEpochMs('since', since);
    return getCerberusConnection()
      .prepare(`SELECT ${FIX_ACT_COLUMNS} FROM fix_acts WHERE node = ? AND check_key = ? AND since >= ? ORDER BY at DESC, id DESC`)
      .all(node, key, since) as CerberusFixActRow[];
  },

  /** Every act of one kind taken at or after `at`, across the fleet, newest first. */
  actedSince(act: CerberusFixActKind, at: number): CerberusFixActRow[] {
    assertEpochMs('at', at);
    return getCerberusConnection()
      .prepare(`SELECT ${FIX_ACT_COLUMNS} FROM fix_acts WHERE act = ? AND at >= ? ORDER BY at DESC, id DESC`)
      .all(act, at) as CerberusFixActRow[];
  },

  /** Forgets every act taken before `at`; answers how many. */
  pruneBefore(at: number): number {
    assertEpochMs('at', at);
    return getCerberusConnection().prepare('DELETE FROM fix_acts WHERE at < ?').run(at).changes;
  },
};
