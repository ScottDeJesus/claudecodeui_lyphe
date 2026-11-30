// protects: server/modules/dispatcher/dispatcher-decided.reader.ts, server/modules/dispatcher/dispatcher-plan.reader.ts, server/shared/types.ts, src/shared/types.ts
// writes: none
//
// A task whose walk holds for an instant its proof needs reaches the lane as phases[].waiting (gaps-finish-in-the-feature,
// phase cloudcli-wait). The lane reads it through waitingSince, beside rulingSince: the whole value as {until, why}, an
// absent key (a dispatcher older than the key) and a null both as null, and anything else refused by its own name, so a
// malformed document is named, never drawn. Both type mirrors declare the field; the plan reader hands the phase's
// waiting key to waitingSince. The reader is imported in node and called with each shape.

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const READER = path.join(REPO, "server/modules/dispatcher/dispatcher-decided.reader.ts");
const PLAN_READER = path.join(REPO, "server/modules/dispatcher/dispatcher-plan.reader.ts");
const MIRRORS = ["server/shared/types.ts", "src/shared/types.ts"];
const firstLine = (error: unknown): string => String((error as Error)?.message ?? error).split("\n")[0];

runCase(async () => {
  if (!existsSync(READER)) return broken("server/modules/dispatcher/dispatcher-decided.reader.ts is not on disk");
  let mod: any;
  try {
    mod = await import(pathToFileURL(READER).href);
  } catch (error) {
    return broken("dispatcher-decided.reader.ts would not load: " + firstLine(error));
  }
  const read = mod.waitingSince;
  if (typeof read !== "function") return broken("dispatcher-decided.reader.ts exports no waitingSince");
  const wrong: string[] = [];
  const until = "2026-11-29T18:30:00Z";
  const why = "the nightly schedule must fire once <b>for real</b>";
  try {
    const got = read({ until, why }, "phase.waiting");
    if (JSON.stringify(got) !== JSON.stringify({ until, why })) wrong.push("a whole waiting reads " + JSON.stringify(got));
  } catch (error) {
    wrong.push("a whole waiting is refused: " + firstLine(error));
  }
  for (const [what, value] of [["an absent key", undefined], ["a null", null]] as const) {
    try {
      const got = read(value, "phase.waiting");
      if (got !== null) wrong.push(what + " reads " + JSON.stringify(got) + ", not null");
    } catch (error) {
      wrong.push(what + " is refused: " + firstLine(error));
    }
  }
  for (const [what, value, name] of [["a bare text", "later", "phase.waiting"], ["a numeric until", { until: 5, why }, "phase.waiting.until"], ["no why", { until }, "phase.waiting.why"]] as const) {
    try {
      const got = read(value, "phase.waiting");
      wrong.push(what + " is read as " + JSON.stringify(got) + " instead of refused");
    } catch (error) {
      if (!firstLine(error).includes(name)) wrong.push(what + " is refused without naming " + name + ": " + firstLine(error));
    }
  }
  for (const mirror of MIRRORS) {
    const text = await readFile(path.join(REPO, mirror), "utf8").catch(() => "");
    if (!/DispatcherPhaseWaiting\s*=\s*\{\s*until:\s*string;\s*why:\s*string;?\s*\}/.test(text)) wrong.push(mirror + " declares no DispatcherPhaseWaiting { until: string; why: string }");
    const phase = text.slice(text.indexOf("export type DispatcherPhase = "));
    if (!/\bwaiting:\s*DispatcherPhaseWaiting\s*\|\s*null/.test(phase.slice(0, phase.indexOf("\n")))) wrong.push(mirror + "'s DispatcherPhase has no waiting: DispatcherPhaseWaiting | null");
  }
  const plan = await readFile(PLAN_READER, "utf8").catch(() => "");
  if (!/waiting:\s*waitingSince\(\s*field\(\s*phase,\s*'waiting'\s*\)/.test(plan)) wrong.push("dispatcher-plan.reader.ts does not hand the phase's waiting key to waitingSince");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("waitingSince read {until, why} whole, absent and null as null, refused three malformed shapes by name; both mirrors declare it and the plan reader wires it");
});
