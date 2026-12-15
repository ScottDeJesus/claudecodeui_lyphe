// protects: server/modules/git/git-status.service.ts, server/modules/git/git.routes.ts, server/modules/git/git-command.service.ts
// writes: none
// The git reads that print a whole file never hold an oversized one: the git panel's GET /diff (readGitFileDiff) on a deleted file
// whose HEAD copy is over 5 MiB and on an untracked file over 5 MiB answers under 5 MiB, and GET /commit-diff and
// POST /generate-commit-message over a 64 MiB committed change grow the server's memory by less than 32 MiB while they run.
// Judged on the real router mounted in a child over a scratch repository; the AI runner is stood in for, no model is called.
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { DIFF_CEILING, HUGE, makeRepo, OVER, probe, unusable } from "../lib/git_router_rig.mjs";

const GROWTH_LIMIT_MB = 32;

runCase(async () => {
  const repo = makeRepo({ huge: true });
  try {
    const ask = async (spec) => {
      const answer = await probe(repo.dir, spec);
      const why = unusable(answer);
      if (why) throw new Error(why);
      return answer.result;
    };
    let gone, fresh, commit, message;
    try {
      gone = await ask({ path: "/diff?project=p&file=gone.txt" });
      fresh = await ask({ path: "/diff?project=p&file=fresh.txt" });
      commit = await ask({ path: `/commit-diff?project=p&commit=${repo.base}` });
      message = await ask({ path: "/generate-commit-message", body: { project: "p", files: ["big.txt"], provider: "claude" } });
    } catch (e) {
      return cannotRun(String(e?.message ?? e));
    }
    const wrong = [];
    if (gone.bytes >= DIFF_CEILING) wrong.push(`git-status.service.ts readGitFileDiff deleted-file case: GET /diff on a deleted file (HEAD ${OVER} bytes) answered ${gone.bytes} bytes`);
    if (fresh.bytes >= DIFF_CEILING) wrong.push(`git-status.service.ts readGitFileDiff untracked-file case: GET /diff on an untracked ${OVER}-byte file answered ${fresh.bytes} bytes`);
    if (commit.growthMB >= GROWTH_LIMIT_MB) wrong.push(`git.routes.ts GET /commit-diff on a commit adding ${HUGE} bytes grew the server by ${commit.growthMB} MiB (answered ${commit.bytes} bytes)`);
    if (message.growthMB >= GROWTH_LIMIT_MB) wrong.push(`git.routes.ts POST /generate-commit-message on a ${HUGE}-byte change grew the server by ${message.growthMB} MiB`);
    if (wrong.length) return broken(wrong.join("; "));
    return held(`/diff answered ${gone.bytes} and ${fresh.bytes} bytes for oversized deleted and untracked files; /commit-diff grew ${commit.growthMB} MiB and /generate-commit-message ${message.growthMB} MiB over a ${HUGE}-byte change`);
  } finally {
    repo.cleanup();
  }
});