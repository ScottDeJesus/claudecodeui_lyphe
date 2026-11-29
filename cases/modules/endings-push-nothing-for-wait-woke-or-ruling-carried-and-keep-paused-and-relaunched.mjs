// protects: server/modules/dispatcher/dispatcher-endings.service.ts
// writes: none
//
// A walk that holds for an instant (wait), wakes from it (woke) or resumes on a ruling (ruling-carried) is the walk at
// work, and nobody is owed a phone buzz for it (gaps-finish-in-the-feature, phase cloudcli-wait): the endings service
// pushes the kinds its ENDING_CODES map names, and that map keeps paused and relaunched and names none of the three.
// The file is read as text: the map's keys are the push's whole vocabulary.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = path.join(REPO, "server/modules/dispatcher/dispatcher-endings.service.ts");
const firstLine = (error) => String(error?.message ?? error).split("\n")[0];

runCase(async () => {
  let src;
  try {
    src = await readFile(FILE, "utf8");
  } catch (error) {
    return broken("dispatcher-endings.service.ts is not readable: " + firstLine(error));
  }
  const map = src.match(/const ENDING_CODES\b[^=]*=\s*new Map[^(]*\(\[([\s\S]*?)\]\);/);
  if (!map) return broken("dispatcher-endings.service.ts declares no ENDING_CODES map");
  const keys = [...map[1].matchAll(/\[\s*(?:'([^']*)'|"([^"]*)"|([A-Za-z_][A-Za-z0-9_]*))\s*,/g)].map((m) => m[1] ?? m[2] ?? m[3]);
  const wrong = [];
  for (const kind of ["paused", "relaunched"]) if (!keys.includes(kind)) wrong.push("ENDING_CODES lost " + kind);
  for (const kind of ["wait", "woke", "ruling-carried"]) if (keys.includes(kind)) wrong.push("ENDING_CODES maps " + kind);
  const named = [...src.matchAll(/['"](wait|woke|ruling-carried)['"]/g)].map((m) => m[1]);
  if (named.length > 0) wrong.push("the file names " + [...new Set(named)].join(", ") + " as a string");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("ENDING_CODES maps " + keys.join(", ") + " and nothing in the file names wait, woke or ruling-carried");
});
