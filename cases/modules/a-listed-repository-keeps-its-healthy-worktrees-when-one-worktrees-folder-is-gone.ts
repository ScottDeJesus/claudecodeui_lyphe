// A repository whose Worktrees list holds one linked worktree with its folder deleted by hand (git: prunable)
// still lists: GET /api/worktrees' service, listWorktrees, resolves with every entry, a healthy worktree keeps
// its real dirty and ahead counts, and the missing one reports changedFileCount 0 with a prunable/missing flag
// that WorktreeDescriptor (server/shared/types.ts) declares.
//
// protects: server/modules/worktrees/services/worktree-list.service.ts, server/shared/types.ts, server/modules/worktrees/services/worktree-git.service.ts
// writes: none

import fs from "node:fs";

import { broken, held, runCase } from "../lib/case.mjs";
import { FLAGS, flagOf, loadService, openRig } from "../lib/worktree_rig.mjs";

const SERVER = "/home/lyphe/.claude/claudecodeui_lyphe/server";

runCase(async (t: any) => {
  const rig = await openRig(t, "wt-list");
  const ok = rig.add("ok", { commit: true, dirty: true });
  const gone = rig.add("gone");
  rig.vanish(gone);
  const { listWorktrees } = await loadService("worktree-list");
  const { runGitCommand } = await loadService("worktree-git");

  const wrong: string[] = [];
  const typesText = fs.readFileSync(SERVER + "/shared/types.ts", "utf8");
  const block = typesText.match(/export type WorktreeDescriptor = \{[\s\S]*?\n\};/)?.[0] ?? "";
  if (!new RegExp("\\b(" + FLAGS.join("|") + ")\\b").test(block)) {
    wrong.push("server/shared/types.ts: WorktreeDescriptor declares none of " + FLAGS.join("/"));
  }

  let result: any;
  try {
    result = await listWorktrees({ projectPath: rig.main }, { runGit: runGitCommand, getProjectByPath: () => null });
  } catch (error: any) {
    wrong.push("server/modules/worktrees/services/worktree-list.service.ts: listWorktrees rejected the whole list (" + (error?.code ?? "") + " " + String(error?.message ?? error) + ")");
    return broken(wrong.join("; "));
  }
  const rows: any[] = result?.worktrees ?? [];
  const by = (branch: string) => rows.find((row) => row.branch === branch);
  if (rows.length !== 3) wrong.push("worktree-list.service.ts: listed " + rows.length + " worktrees, not 3");
  if (by("ok")?.changedFileCount !== 1 || by("ok")?.ahead !== 1 || flagOf(by("ok"))) {
    wrong.push("worktree-list.service.ts: the healthy worktree read changedFileCount " + by("ok")?.changedFileCount + ", ahead " + by("ok")?.ahead + ", flag " + flagOf(by("ok")) + " (want 1, 1, no flag)");
  }
  if (!by("gone") || by("gone").changedFileCount !== 0 || !flagOf(by("gone"))) {
    wrong.push("worktree-list.service.ts: the missing worktree read changedFileCount " + by("gone")?.changedFileCount + " and flag " + flagOf(by("gone")) + " (want 0 and a prunable/missing flag)");
  }
  if (by("main") && flagOf(by("main"))) wrong.push("worktree-list.service.ts: the main worktree is flagged prunable/missing");
  void ok;

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("3 worktrees listed: ok changedFileCount 1 ahead 1, gone changedFileCount 0 flagged, main unflagged; WorktreeDescriptor declares the flag");
});
