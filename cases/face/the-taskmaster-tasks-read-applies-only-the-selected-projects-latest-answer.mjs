// protects: src/modules/task-master/context/TaskMasterContext.tsx
// writes: none
// Starting from project A selected with its TaskMaster tasks read in flight -> project B is selected, or a taskmaster-tasks-updated broadcast starts a newer read -> refreshTasks in TaskMasterContext.tsx bumps a request counter of its own and, after each await, applies setTasks/setNextTask/handleError/setIsLoadingTasks only when that counter is still the latest and currentProjectIdRef.current is still the project it asked for, so A's late answer never shows A's tasks or next task under B, never wipes B's list on error, and never clears B's loading state.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";
import { staleAnswerFindings } from "../lib/stale_answer_guard.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PLACES = [
  {
    "file": "src/modules/task-master/context/TaskMasterContext.tsx",
    "fn": "refreshTasks",
    "call": "tasks",
    "project": "currentProjectIdRef"
  }
];

runCase(async () => {
  const found = staleAnswerFindings(ROOT, PLACES);
  if (found.length) return broken(found.join(" | "));
  return held("refreshTasks bumps its own counter and checks it and currentProjectIdRef after every await before each setter");
});
