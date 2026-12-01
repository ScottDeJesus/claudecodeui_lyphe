// protects: server/shared/dispatcher-command.ts, server/modules/providers/services/session-conversations-search.service.ts, server/modules/deepseek/deepseek-usage.service.ts, server/modules/cli-version/cli-version.service.ts, server/modules/transcript-engine/engine-process.ts, server/modules/agent/agent.routes.ts, server/modules/accounts/pacer-door.ts
// writes: none
//
// Node's child_process.spawn forks on the thread that runs the event loop, and the kernel copies the parent's page tables
// before fork returns: in the 900 MB CloudCLI server each spawn holds every chat socket for milliseconds that grow with its
// memory (card "Chat screens may stall briefly each time the server starts a background task"). The seven files below are
// the frequent or per-request spawners the diagnosis names; the cure moves their forks into a helper outside the server.
// Each file is read as text with its comments dropped: one that still names node:child_process or cross-spawn can fork
// from the server's own process, and the verdict names it.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FILES = [
  "server/shared/dispatcher-command.ts",
  "server/modules/providers/services/session-conversations-search.service.ts",
  "server/modules/deepseek/deepseek-usage.service.ts",
  "server/modules/cli-version/cli-version.service.ts",
  "server/modules/transcript-engine/engine-process.ts",
  "server/modules/agent/agent.routes.ts",
  "server/modules/accounts/pacer-door.ts"
];
const FORKERS = /['"](?:node:)?child_process['"]|['"]cross-spawn['"]/g;
const firstLine = (error) => String(error?.message ?? error).split("\n")[0];

/** The code with block comments and whole-line or trailing // comments dropped (a // inside a string after code stays). */
function code(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((line) => (/^\s*\/\//.test(line) ? "" : line.replace(/\s\/\/\s.*$/, "")))
    .join("\n");
}

runCase(async () => {
  const failing = [];
  for (const rel of FILES) {
    let src;
    try {
      src = await readFile(path.join(REPO, rel), "utf8");
    } catch (error) {
      failing.push(path.basename(rel) + " unreadable(" + firstLine(error).slice(0, 40) + ")");
      continue;
    }
    const lines = code(src).split("\n");
    const hits = [];
    lines.forEach((line, i) => {
      if (line.match(FORKERS)) hits.push(String(i + 1));
    });
    if (hits.length > 0) failing.push(path.basename(rel) + ":" + hits.join(","));
  }
  // Base names and line numbers only: the kit cuts a verdict at 400 characters, and every failing place must fit in it.
  if (failing.length > 0) return broken("child_process/cross-spawn named at " + failing.join(" "));
  return held("none of the " + FILES.length + " diagnosed spawn sites names node:child_process or cross-spawn");
});
