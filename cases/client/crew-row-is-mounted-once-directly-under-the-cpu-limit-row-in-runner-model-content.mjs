// protects: src/modules/settings/tabs/agents-settings/sections/content/RunnerModelContent.tsx, src/modules/settings/tabs/agents-settings/sections/content/RunnerCrewRow.tsx
// writes: none
//
// The "Who picks the crew" row stands directly under the CPU limit row on Settings → Agents (modular-pipelines--settings-row,
// phase 1): RunnerModelContent.tsx imports RunnerCrewRow from its own file in the content folder and draws it once, the next
// element after <RunnerCpuLimitRow />. The files are read as text, comments left out; nothing is imported or run.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIR = "src/modules/settings/tabs/agents-settings/sections/content/";
const ROW = path.join(REPO, DIR + "RunnerCrewRow.tsx");
const code = (text) =>
  text.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const CONTENT = path.join(REPO, DIR + "RunnerModelContent.tsx");
const IMPORT = /import\s+RunnerCrewRow\s+from\s*['"](?:@\/modules\/settings\/tabs\/agents-settings\/sections\/content\/RunnerCrewRow|\.\/RunnerCrewRow)['"]/;

runCase(async () => {
  let text;
  try {
    text = code(await readFile(CONTENT, "utf8"));
  } catch {
    return broken(DIR + "RunnerModelContent.tsx is not on disk");
  }
  const wrong = [];
  try {
    await readFile(ROW, "utf8");
  } catch {
    wrong.push(DIR + "RunnerCrewRow.tsx is not on disk");
  }
  if (!IMPORT.test(text)) wrong.push("RunnerModelContent.tsx does not import RunnerCrewRow from the content folder");
  const rows = [...text.matchAll(/<RunnerCrewRow\b[^>]*\/>/g)];
  const cpus = [...text.matchAll(/<RunnerCpuLimitRow\b[^>]*\/>/g)];
  if (rows.length !== 1) wrong.push("RunnerModelContent.tsx draws <RunnerCrewRow /> " + rows.length + " times, not once");
  if (cpus.length !== 1) wrong.push("RunnerModelContent.tsx draws <RunnerCpuLimitRow /> " + cpus.length + " times, not once");
  if (rows.length === 1 && cpus.length === 1) {
    const end = cpus[0].index + cpus[0][0].length;
    if (rows[0].index < end) wrong.push("<RunnerCrewRow /> is drawn above the CPU limit row, not under it");
    else {
      const between = text.slice(end, rows[0].index).trim();
      if (between !== "") wrong.push("something stands between the CPU limit row and the crew row: " + between.slice(0, 80));
    }
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("RunnerModelContent.tsx imports RunnerCrewRow and draws it once, the next element after <RunnerCpuLimitRow />");
});
