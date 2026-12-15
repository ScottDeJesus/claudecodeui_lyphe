// A linked worktree whose folder was deleted by hand (git: prunable) is removed by removeWorktree without
// force — git no longer lists it and no status is run in its missing folder — while a healthy worktree with an
// untracked file is still refused 409 WORKTREE_DIRTY.
//
// protects: server/modules/worktrees/services/worktree-remove.service.ts, server/modules/worktrees/services/worktree-git.service.ts
// writes: none

import { broken, held, runCase } from "../lib/case.mjs";
import { git, loadService, openRig } from "../lib/worktree_rig.mjs";

const SRC = "server/modules/worktrees/services/worktree-remove.service.ts";

runCase(async (t: any) => {
  const rig = await openRig(t, "wt-remove");
  const ok = rig.add("ok", { dirty: true });
  const gone = rig.add("gone");
  rig.vanish(gone);
  const { removeWorktree } = await loadService("worktree-remove");
  const { runGitCommand } = await loadService("worktree-git");
  const deps = { runGit: runGitCommand, projects: { getProjectByPath: () => null, archiveProject: async () => {} } };
  const remove = (worktreePath: string) => removeWorktree({ projectPath: rig.main, worktreePath, force: false, deleteBranch: false }, deps);

  const wrong: string[] = [];
  try {
    await remove(ok);
    wrong.push(SRC + ": a dirty healthy worktree was removed without force");
  } catch (error: any) {
    if (error?.statusCode !== 409 || error?.code !== "WORKTREE_DIRTY") {
      wrong.push(SRC + ": a dirty healthy worktree was refused " + error?.statusCode + " " + error?.code + ", not 409 WORKTREE_DIRTY");
    }
  }
  try {
    await remove(gone);
  } catch (error: any) {
    wrong.push(SRC + ": removing the missing worktree without force rejected " + error?.statusCode + " " + error?.code + " " + String(error?.message ?? error));
  }
  const listed = git(rig.main, "worktree", "list", "--porcelain");
  if (listed.includes("worktree " + gone)) wrong.push(SRC + ": git still lists the missing worktree after removeWorktree");
  if (!listed.includes("worktree " + ok)) wrong.push(SRC + ": the healthy worktree is gone from git's list");

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("dirty healthy worktree: 409 WORKTREE_DIRTY and kept; missing worktree: removed without force");
});
