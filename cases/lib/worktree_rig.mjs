// worktree_rig.mjs — a scratch git repository with linked worktrees, for the cases that judge server/modules/worktrees.
//
//   import { openRig, loadService, git, FLAGS, flagOf } from "../lib/worktree_rig.mjs";
//   const rig = await openRig(t, "label");        // rig.main is a repo on branch main with one commit
//   const ok = rig.add("ok", { commit: true, dirty: true });   // a linked worktree: a commit ahead, an untracked file
//   rig.vanish(gone);                              // delete a worktree's folder by hand: git reports it prunable
//
// Everything lives in one scratch folder the kit removes when the case ends.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { CannotRun } from "./case.mjs";
import { scratchDir } from "./scratch.mjs";

const SERVER = "/home/lyphe/.claude/claudecodeui_lyphe/server";

/** The field names a descriptor may carry for a worktree git calls prunable or whose folder is missing. */
export const FLAGS = ["isPrunable", "isMissing", "prunable", "missing"];
export const flagOf = (row) => FLAGS.some((key) => row?.[key] === true);

export function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

/** A worktrees service by its stem (worktree-list, worktree-git, ...): not on disk or not loading cannot run. */
export async function loadService(stem) {
  const file = `${SERVER}/modules/worktrees/services/${stem}.service.ts`;
  if (!fs.existsSync(file)) throw new CannotRun(`${file} is not on disk`);
  try {
    return await import(file);
  } catch (error) {
    throw new CannotRun(`${file} would not load — ${String(error?.message ?? error).split("\n")[0]}`);
  }
}

export async function openRig(t, label) {
  // Git reads these from the process, for the case's own calls and for the server code's.
  Object.assign(process.env, {
    GIT_AUTHOR_NAME: "case", GIT_AUTHOR_EMAIL: "case@localhost", GIT_COMMITTER_NAME: "case", GIT_COMMITTER_EMAIL: "case@localhost",
    GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
  });
  const root = fs.realpathSync(await scratchDir(t, label));
  const main = path.join(root, "main");
  git(root, "init", "-q", "-b", "main", main);
  git(main, "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "first");
  return {
    root,
    main,
    add(branch, { commit = false, dirty = false } = {}) {
      const dir = path.join(root, branch);
      git(main, "worktree", "add", "-q", "-b", branch, dir);
      if (commit) {
        fs.writeFileSync(path.join(dir, `${branch}.txt`), branch + "\n");
        git(dir, "add", "-A");
        git(dir, "-c", "commit.gpgsign=false", "commit", "-q", "-m", `${branch} work`);
      }
      if (dirty) fs.writeFileSync(path.join(dir, "scratch.txt"), "untracked\n");
      return dir;
    },
    /** Deletes a worktree's folder, which this rig made inside its own scratch root. */
    vanish(dir) {
      if (!dir.startsWith(root + path.sep)) throw new Error("not a folder of this rig: " + dir);
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
