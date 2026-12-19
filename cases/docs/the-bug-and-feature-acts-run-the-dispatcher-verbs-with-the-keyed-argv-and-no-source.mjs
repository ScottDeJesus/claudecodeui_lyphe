// protects: server/modules/daybook-feedback/, server/modules/kanban/kanban-boards.service.ts
// writes: none
//
// (Read across every .ts file of the module: the acts, their verbs and their inputs may live in separate files.)
// The Bug and Feature acts press real verbs (a ticket, a roadmap idea, a Gina board), so they are read as they stand, never pressed:
// the acts file runs the dispatcher's bug file with the keyed argv and no --source, reads its first line, answers 409 decided and
// 502 made, finds Gina's board with listBoards (detector boards left out) and makes it with createBoard; the Feature asks
// show daybook-note-<id> first and adds through the roadmap's own write path; kanban-boards.service.ts holds none of it.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const codeOf = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const DIR = "server/modules/daybook-feedback";

runCase(async () => {
  let acts;
  try { acts = fs.readdirSync(path.join(ROOT, DIR)).filter((f) => f.endsWith(".ts")).map((f) => codeOf(fs.readFileSync(path.join(ROOT, DIR, f), "utf8"))).join("\n"); } catch { return broken(DIR + " is not on disk"); }
  if (!acts.trim()) return broken(DIR + " holds no .ts file");
  const wrong = [];
  if (!/runDispatcherCommand\(/.test(acts)) wrong.push("no runDispatcherCommand call");
  const argv = [["'bug', 'file', '--path'", /'bug',\s*'file',\s*'--path'/], ["--title=<title>", /['`]--title=/], ["'--priority'", /'--priority'/], ["'--key', daybook-note:<id>", /'--key',\s*['`]daybook-note:/], ["'--' before the words", /'--',\s*\w/]];
  for (const [label, re] of argv) if (!re.test(acts)) wrong.push("the bug file argv lacks " + label);
  if (/--source/.test(acts)) wrong.push("the acts name --source (bug_file.py takes only nightly or cerberus there)");
  for (const word of ["ALREADY FILED", "REOPENED", "'decided'", "502", "422"]) if (!acts.includes(word)) wrong.push("the acts never name " + word);
  if (!/FILED/.test(acts) || !/ticket/.test(acts)) wrong.push("the acts do not read the 'FILED ticket N' line");
  if (!/listBoards/.test(acts) || !/KANBAN_BOARD_DETECTORS|detector/.test(acts)) wrong.push("Gina's board is not looked up with listBoards, detector boards left out");
  if (!/createBoard\(\s*\{\s*name:\s*(?:'Gina'|[A-Z_]+)/.test(acts) || !/=\s*'Gina'|name:\s*'Gina'/.test(acts)) wrong.push("no createBoard({ name: 'Gina', ... })");
  if (!/'show'/.test(acts) || !/daybook-note-/.test(acts)) wrong.push("the Feature does not ask show daybook-note-<id> first");
  if (!/roadmap-write|writeArgv/.test(acts)) wrong.push("the Feature does not use the roadmap's write path");
  if (!/kind:\s*'plan'/.test(acts)) wrong.push("the Feature adds no {kind: 'plan'}");
  let boards = "";
  try { boards = fs.readFileSync(path.join(ROOT, "server/modules/kanban/kanban-boards.service.ts"), "utf8"); } catch { return broken("kanban-boards.service.ts is not on disk"); }
  if (/daybook|'Gina'/i.test(boards)) wrong.push("kanban-boards.service.ts holds Gina's lookup (it belongs in the acts module)");
  if (wrong.length) return broken(wrong.slice(0, 4).join("; "));
  return held("bug file argv keyed daybook-note:<id> with no --source; FILED/ALREADY FILED/REOPENED/REFUSED read; 409 decided, 502, 422; Gina board by listBoards over non-detector boards, createBoard Gina; Feature show then roadmap add {kind: plan}; kanban-boards.service.ts untouched by it");
});
