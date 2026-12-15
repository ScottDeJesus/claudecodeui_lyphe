// A linked worktree whose folder was deleted by hand (git: prunable) is a clear 4xx for mergeWorktree — not the
// 500 GIT_SPAWN_FAILED a status run in the missing folder gives — and the main worktree is left as it was;
// a clean healthy worktree holding a commit still merges into main.
//
// protects: server/modules/worktrees/services/worktree-merge.service.ts, server/modules/worktrees/services/worktree-git.service.ts
// writes: none

import { broken, held, runCase } from "../lib/case.mjs";
import { git, loadService, openRig } from "../lib/worktree_rig.mjs";

const SRC = "server/modules/worktrees/services/worktree-merge.service.ts";

runCase(async (t: any) => {
  const rig = await openRig(t, "wt-merge");
  const ok = rig.add("ok", { commit: true });
  const gone = rig.add("gone");
  rig.vanish(gone);
  const { mergeWorktree } = await loadService("worktree-merge");
  const { runGitCommand } = await loadService("worktree-git");
  const deps = { runGit: runGitCommand, removeWorktree: async () => { throw new Error("removeWorktree is not wanted here"); } };
  const merge = (worktreePath: string) => mergeWorktree({ projectPath: rig.main, worktreePath, squash: false, removeAfterMerge: false }, deps);
  const headBefore = git(rig.main, "rev-parse", "HEAD");

  const wrong: string[] = [];
  try {
    await merge(gone);
    wrong.push(SRC + ": merging the missing worktree resolved");
  } catch (error: any) {
    const status = error?.statusCode;
    if (typeof status !== "number" || status < 400 || status > 499 || error?.code === "GIT_SPAWN_FAILED") {
      wrong.push(SRC + ": merging the missing worktree rejected " + status + " " + error?.code + " (" + String(error?.message ?? error) + "), not a 4xx");
    }
  }
  if (git(rig.main, "rev-parse", "HEAD") !== headBefore) wrong.push(SRC + ": main moved after the refused merge");
  try {
    const merged = await merge(ok);
    if (merged?.mergedBranch !== "ok") wrong.push(SRC + ": the healthy merge answered mergedBranch " + merged?.mergedBranch);
  } catch (error: any) {
    wrong.push(SRC + ": merging the clean healthy worktree rejected " + error?.statusCode + " " + error?.code + " " + String(error?.message ?? error));
  }
  if (!git(rig.main, "branch", "--merged", "main").split("\n").some((line) => line.replace(/^[*+\s]+/, "").trim() === "ok")) {
    wrong.push(SRC + ": branch ok is not merged into main afterwards");
  }
  void ok;

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("missing worktree: a 4xx and main unmoved; clean healthy worktree: merged into main");
});
