// protects: server/modules/git/git.routes.ts
// writes: none
// POST /api/git/checkout (card: Git panel checkout route lets --force or . through): a branch must never reach git as an option or a pathspec.
// Reads the file with the repo's typescript and runs its branch validator (its own source in a vm, or the module it
// imports it from) on -f, --force, ., .., -p, --merge, --detach and on main, feat/x; then reads every
// ['checkout', …, <branch>] argv in the file. Nothing is written; no repo is touched.
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { judgeFile } from "../lib/branch_guard.mjs";

runCase(async () => {
  const r: any = await judgeFile("server/modules/git/git.routes.ts");
  if (r.cannot) return cannotRun(r.cannot);
  if (r.wrong.length) return broken(r.wrong.join("; "));
  return held(r.summary);
});
