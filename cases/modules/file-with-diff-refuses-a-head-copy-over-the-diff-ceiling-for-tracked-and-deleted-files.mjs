// protects: server/modules/git/git.routes.ts, server/modules/git/git-repository.service.ts
// writes: none
// GET /file-with-diff reads a tracked or deleted file's committed copy only after asking its size (git cat-file -s) and refuses
// one over MAXIMUM_DIFF_FILE_BYTES with 413 FILE_TOO_LARGE, while a small tracked file still gets its HEAD text and a staged
// file HEAD lacks still gets an empty oldContent. Judged on the real router mounted in a child over a scratch repository.
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { makeRepo, OVER, probe, unusable } from "../lib/git_router_rig.mjs";

runCase(async () => {
  const repo = makeRepo();
  try {
    const ask = async (file) => {
      const answer = await probe(repo.dir, { path: `/file-with-diff?project=p&file=${encodeURIComponent(file)}` });
      const why = unusable(answer);
      if (why) throw new Error(why);
      return answer.result;
    };
    let shrunk, gone, small, added;
    try {
      [shrunk, gone, small, added] = [await ask("shrunk.txt"), await ask("gone.txt"), await ask("small.txt"), await ask("added.txt")];
    } catch (e) {
      return cannotRun(String(e?.message ?? e));
    }
    const wrong = [];
    const refused = (r) => r.status === 413 && r.code === "FILE_TOO_LARGE";
    const said = (r) => `${r.status}${r.code ? " " + r.code : ""} with oldContent of ${r.oldContentLength ?? "no"} chars`;
    if (!refused(shrunk)) wrong.push(`git.routes.ts GET /file-with-diff, tracked file (HEAD ${OVER} bytes, working copy 5) answered ${said(shrunk)}, not 413 FILE_TOO_LARGE`);
    if (!refused(gone)) wrong.push(`git.routes.ts GET /file-with-diff, deleted file (HEAD ${OVER} bytes) answered ${said(gone)}, not 413 FILE_TOO_LARGE`);
    if (small.status !== 200 || small.oldContent !== "old\n" || small.currentContent !== "new\n") wrong.push(`git.routes.ts GET /file-with-diff, small tracked file answered ${said(small)}, not 200 with its HEAD text`);
    if (added.status !== 200 || added.oldContent !== "" || added.currentContent !== "added\n") wrong.push(`git.routes.ts GET /file-with-diff, staged file not in HEAD answered ${said(added)}, not 200 with empty oldContent`);
    if (wrong.length) return broken(wrong.join("; "));
    return held("git.routes.ts GET /file-with-diff: tracked and deleted files over the ceiling at HEAD answer 413 FILE_TOO_LARGE; a small tracked file keeps its HEAD text and a file HEAD lacks an empty oldContent");
  } finally {
    repo.cleanup();
  }
});