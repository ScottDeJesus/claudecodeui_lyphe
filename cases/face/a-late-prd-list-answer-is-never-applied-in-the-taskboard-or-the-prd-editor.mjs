// protects: src/modules/task-master/hooks/useProjectPrdFiles.ts, src/modules/prd-editor/hooks/usePrdRegistry.ts
// writes: none
// Starting from project A selected with its PRD list read in flight -> the projectId the hook is given changes to B, or a newer refresh starts -> refreshPrdFiles in useProjectPrdFiles.ts and refreshExistingPrds in usePrdRegistry.ts each bump a request counter of their own and, after each await, call setPrdFiles/setIsLoadingPrdFiles or setExistingPrds only when that counter is still the latest, so the TaskBoard's PRD list and the PRD editor's existing names never show the previous project's files.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";
import { staleAnswerFindings } from "../lib/stale_answer_guard.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PLACES = [
  {
    "file": "src/modules/task-master/hooks/useProjectPrdFiles.ts",
    "fn": "refreshPrdFiles",
    "call": "prdFiles"
  },
  {
    "file": "src/modules/prd-editor/hooks/usePrdRegistry.ts",
    "fn": "refreshExistingPrds",
    "call": "prdFiles"
  }
];

runCase(async () => {
  const found = staleAnswerFindings(ROOT, PLACES);
  if (found.length) return broken(found.join(" | "));
  return held("refreshPrdFiles and refreshExistingPrds each bump their own counter and check it after every await before each setter");
});
