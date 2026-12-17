// A task whose status or priority is spelled like an Object.prototype member (constructor, toString, valueOf, hasOwnProperty,
// __proto__) ranks as an unknown value in sortTasks (card c-2752). The rank tables in taskSorting.ts are plain objects, so a read
// of such a key returns an inherited member that '?? 999' / '?? 0' never replaces; Number() of it is NaN and the comparator
// strands the task at the front. Held means: sorting by status puts every such task with the unknown statuses (last when
// ascending, first when descending) and the known statuses keep their order; sorting by priority puts every such task below
// 'low' (the unknown rank) and the known priorities keep their order.
//
// taskSorting.ts is bundled from disk (with the taskKanban keys it imports through @/) by the repo's esbuild (through its tsx when the
// root has none) into a scratch folder this case makes and removes, then imported. Nothing else is read or written.
//
// protects: src/modules/task-master/utils/taskSorting.ts
// writes: none

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = new URL("../../", import.meta.url).pathname;
const SORTING = "src/modules/task-master/utils/taskSorting.ts";
const req = createRequire(path.join(REPO, "package.json"));

function loadEsbuild() {
  for (const load of [() => req("esbuild"), () => createRequire(req.resolve("tsx"))("esbuild")]) {
    try {
      return load();
    } catch {}
  }
  return null;
}

const T = (id, extra) => ({ id, title: "task " + id, ...extra });
const STATUS_TASKS = [
  T(1, { status: "constructor" }),
  T(2, { status: "done" }),
  T(3, { status: "pending" }),
  T(4, { status: "toString" }),
  T(5, { status: "completed" }),
  T(6, { status: "valueOf" }),
  T(7, { status: "__proto__" }),
  T(8, { status: "hasOwnProperty" }),
  T(9, { status: "in-progress" }),
];
const STATUS_UNKNOWN = [1, 4, 5, 6, 7, 8];
const STATUS_KNOWN_ASC = [3, 9, 2];
const PRIORITY_TASKS = [
  T(1, { priority: "constructor" }),
  T(2, { priority: "high" }),
  T(3, { priority: "low" }),
  T(4, { priority: "toString" }),
  T(5, { priority: "bogus" }),
  T(6, {}),
  T(7, { priority: "valueOf" }),
  T(8, { priority: "__proto__" }),
];
const PRIORITY_UNKNOWN = [1, 4, 5, 7, 8];
const PRIORITY_KNOWN_ASC = [3, 6, 2];

const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const asSet = (ids) => ids.slice().sort((a, b) => a - b);

/** Messages for one sorted id list: the unknown ids as a block at one end, the known ids in order at the other. */
function judgeOrder(label, ids, unknown, knownAsc, order) {
  const n = unknown.length;
  const unknownEnd = order === "asc" ? (label === "status" ? "end" : "start") : label === "status" ? "start" : "end";
  const known = order === "asc" ? knownAsc : knownAsc.slice().reverse();
  const head = unknownEnd === "start" ? ids.slice(0, n) : ids.slice(ids.length - n);
  const rest = unknownEnd === "start" ? ids.slice(n) : ids.slice(0, ids.length - n);
  const out = [];
  if (!same(asSet(head), asSet(unknown)) || !same(rest, known)) {
    out.push(
      "sorting by " + label + " " + order + " gives #" + ids.join(", #") + ", want the unknown " + label + " tasks #" + unknown.join(", #") +
        " together at the " + unknownEnd + " and the known ones #" + known.join(", #") + " in order",
    );
  }
  return out;
}

runCase(async () => {
  if (!fs.existsSync(path.join(REPO, SORTING))) return broken(SORTING + ": the file is gone");
  const esbuild = loadEsbuild();
  if (!esbuild) return cannotRun("esbuild loads neither from the repo nor through its tsx");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "task-sorting-case-"));
  try {
    const out = path.join(dir, "taskSorting.mjs");
    const built = await esbuild.build({
      entryPoints: [path.join(REPO, SORTING)], bundle: true, write: false, format: "esm", logLevel: "silent",
      alias: { "@": path.join(REPO, "src") },
    });
    fs.writeFileSync(out, built.outputFiles[0].text);
    const { sortTasks } = await import(pathToFileURL(out).href);
    const ids = (tasks, field, order) => sortTasks(tasks, field, order).map((x) => x.id);
    const found = [];
    for (const order of ["asc", "desc"]) {
      for (const m of judgeOrder("status", ids(STATUS_TASKS, "status", order), STATUS_UNKNOWN, STATUS_KNOWN_ASC, order)) found.push(SORTING + " (status order, STATUS_ORDER): " + m);
      for (const m of judgeOrder("priority", ids(PRIORITY_TASKS, "priority", order), PRIORITY_UNKNOWN, PRIORITY_KNOWN_ASC, order)) found.push(SORTING + " (priority order, PRIORITY_ORDER): " + m);
    }
    if (found.length) return broken(found.join(" | "));
    return held("sortTasks ranks constructor/toString/valueOf/hasOwnProperty/__proto__ statuses and priorities as unknown, asc and desc, the known ones in order");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
