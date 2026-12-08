// protects: server/modules/companion/eyes/run-scopes.ts
// writes: none
//
// A round of an --until-pass chain can carry more than one review: athena-<n> (or review-<n>) first, then each joined
// also-<soul>-<n> with its own findings file. read_run's findings scope must give every findings file of the NEWEST round,
// in stage order, then the report of the fix pass after that round — never only the last findings stage, and never a file
// of an earlier round. The case builds a scratch state root (dispatch-souls, dispatch-chains, pipeline-reviews), points
// DISPATCH_SOULS_STATE_DIR at it, stages a finished chain athena-1, fix-1, athena-2, also-argus-2, fix-2, and reads
// readRunScope(..., 'findings', panel false) with short files so no reader is called. The scratch folder is removed.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const MODULE = "server/modules/companion/eyes/run-scopes.ts";
const firstLine = (error: unknown) => String((error as Error)?.message ?? error).split("\n")[0];

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const dir: string = await scratchDir(t, "run-findings-joined-round");
  const souls = path.join(dir, "dispatch-souls");
  const chains = path.join(dir, "dispatch-chains");
  const slug = "athena-case-joined-round";
  const reviews = path.join(dir, "pipeline-reviews", slug);
  for (const d of [souls, chains, reviews]) fs.mkdirSync(d, { recursive: true });
  process.env.DISPATCH_SOULS_STATE_DIR = souls;

  const file = (p: string, text: string) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
  const r1 = file(path.join(reviews, slug + "-athena-1.md"), "MARK-ROUND1-ATHENA old finding\n");
  const fix1 = file(path.join(souls, "launch-fix-1", "result.md"), "MARK-ROUND1-FIX closed the old finding\n");
  const a2 = file(path.join(reviews, slug + "-athena-2.md"), "MARK-ATHENA-2 the first reviewer's finding\n");
  const g2 = file(path.join(reviews, slug + "-also-argus-2.md"), "MARK-ARGUS-2 the joined reviewer's finding\n");
  const fix2 = file(path.join(souls, "launch-fix-2", "result.md"), "MARK-FIX-2 answered both review files\n");
  const now = Math.floor(Date.now() / 1000);
  const stage = (name: string, at: number, extra: Record<string, unknown>) => ({ name, launch: "launch-" + name, attempt: 1, status: "done", verdict: null, at, ended_at: at + 5, text: null, findings: null, ...extra });
  const id = "chain-athena-case-joined-round-20261208-000000-abcd";
  file(path.join(chains, id, "chain.json"), JSON.stringify({
    status: "done", slug, agent: "hephaestus", stage: null, cause: "", started_at: now - 600, ended_at: now - 10, updated_at: now - 10,
    stages: [
      stage("athena-1", now - 500, { findings: r1 }),
      stage("fix-1", now - 400, { text: fix1 }),
      stage("athena-2", now - 300, { findings: a2 }),
      stage("also-argus-2", now - 200, { findings: g2 }),
      stage("fix-2", now - 100, { text: fix2 }),
    ],
  }));

  let mod: any;
  try { mod = await import(pathToFileURL(path.join(REPO, MODULE)).href); }
  catch (e) { return cannotRun("run-scopes.ts would not load: " + firstLine(e)); }
  if (typeof mod.readRunScope !== "function") return cannotRun("run-scopes.ts exports no readRunScope");

  const deps: any = { userId: 0, refuse: (s: string) => ({ content: [{ type: "text", text: "REFUSED: " + s }], isError: true }) };
  const run = { kind: "chain", id, plan: null, task: null, chatSessionId: null };
  let answer: string;
  try {
    const result = await mod.readRunScope(deps, run, "findings", false, undefined);
    answer = (result?.content ?? []).map((b: { text?: string }) => b.text ?? "").join("\n");
  } catch (e) { return broken("run-scopes.ts: readRunScope findings threw " + firstLine(e)); }

  const at = (mark: string) => answer.indexOf(mark);
  const wrong: string[] = [];
  if (answer.startsWith("REFUSED")) return broken("run-scopes.ts: the findings read refused: " + answer.slice(0, 200));
  if (at("MARK-ATHENA-2") < 0) wrong.push("run-scopes.ts: the round's first review (athena-2) is missing from the findings answer");
  if (at("MARK-ARGUS-2") < 0) wrong.push("run-scopes.ts: the joined review (also-argus-2) is missing from the findings answer");
  if (at("MARK-FIX-2") < 0) wrong.push("run-scopes.ts: fix-2's report is missing from the findings answer");
  if (at("MARK-ATHENA-2") >= 0 && at("MARK-ARGUS-2") >= 0 && at("MARK-ATHENA-2") > at("MARK-ARGUS-2")) wrong.push("run-scopes.ts: also-argus-2 comes before athena-2");
  if (at("MARK-FIX-2") >= 0 && at("MARK-FIX-2") < Math.max(at("MARK-ATHENA-2"), at("MARK-ARGUS-2"))) wrong.push("run-scopes.ts: fix-2's report comes before a review file of round 2");
  if (at("MARK-ROUND1-ATHENA") >= 0 || at("MARK-ROUND1-FIX") >= 0) wrong.push("run-scopes.ts: round 1's review or fix shows in the newest round's findings");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("run-scopes.ts: findings gave athena-2, then also-argus-2, then fix-2's report, and nothing of round 1");
});
