#!/usr/bin/env node
/**
 * Make lint-staged put hidden unstaged changes back whenever it will not revert from a backup.
 *
 * Before its tasks, lint-staged 16.3.2 hides the unstaged hunks of partially staged files with
 * `git checkout --force`. When a task fails, restoreUnstagedChangesSkipped (lib/state.js) skips
 * putting them back, on the reasoning that the full revert from the backup stash will. Two
 * defects break that reasoning:
 *   - its `if (!ctx.shouldRevert) { false }` has lost its `return`, so `--no-stash` skips it;
 *   - the CLI leaves `revert` on under `--diff`, which turns the backup off, so nothing reverts.
 * Either way the edits are gone, with no stash to recover them from. The restore may be skipped
 * only when the full revert can actually run: revert on AND a backup made. That is the same test
 * applyModificationsSkipped uses. This runs at postinstall so every fresh install carries the
 * fix, and it is safe to run again: a file already cured is left as it is.
 *
 * @module scripts/fix-lint-staged-restore
 */

import { promises as fs } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STATE_JS = path.join(__dirname, '..', 'node_modules', 'lint-staged', 'lib', 'state.js');
// Matches the shipped branch and the return-only form an upstream fix would carry.
const REVERT_ONLY_BRANCH = /if \(!ctx\.shouldRevert\) \{\s*(?:return )?false\s*\}/;
const CURED_BRANCH = 'if (!ctx.shouldRevert || !ctx.shouldBackup) {\n    return false\n  }';

async function readStateJs() {
  try {
    return await fs.readFile(STATE_JS, 'utf8');
  } catch (err) {
    // A production install (--omit=dev) has no lint-staged: nothing to cure.
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

async function fixLintStagedRestore() {
  const source = await readStateJs();
  if (source === null || source.includes(CURED_BRANCH)) return;
  if (!REVERT_ONLY_BRANCH.test(source)) {
    console.warn(`[postinstall] lint-staged: ${STATE_JS} no longer has the restoreUnstagedChangesSkipped shape this patch knows; check that a failing --diff run still restores unstaged changes`);
    return;
  }
  await fs.writeFile(STATE_JS, source.replace(REVERT_ONLY_BRANCH, CURED_BRANCH));
  console.log(`[postinstall] lint-staged: unstaged changes are now restored when no backup revert runs, in ${STATE_JS}`);
}

fixLintStagedRestore().catch((err) => {
  console.error(`[postinstall] lint-staged: could not patch ${STATE_JS}: ${err.message}`);
  process.exitCode = 1;
});
